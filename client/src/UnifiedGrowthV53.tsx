// Phân hệ Giao diện Thống nhất V5.3 (A2, B1, B2, B3, B4, B5) — Tái cấu trúc sạch,
// dùng chung hạ tầng API /api/v53/* và giữ nguyên tuyệt đối hàng rào Store-Safe trên App Mobile.

import { useEffect, useState } from "react";
import { openCasioDrawer } from "./CasioDrawer";
import { isNativeApp } from "./nativeApp";
import { SatZeroCostGraphingCalc } from "./SatZeroCostGraphingCalc";
import { toast } from "./Toast";

async function fetchJsonV53(url: string, init?: RequestInit): Promise<any> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || `HTTP ${res.status}`);
  return data;
}

async function copySafeV53(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

// ============================================================================
// A2. TRANG CÔNG KHAI MÁY TÍNH ĐỒ THỊ DIGITAL SAT CHUẨN BLUEBOOK (/may-tinh-do-thi)
// ============================================================================
const SAT_PRESETS_V53: Array<{ label: string; seeds: string[] }> = [
  {
    label: "Đỉnh Parabol & Giao điểm",
    seeds: ["f(x) = x^2 - 4x + 1", "g(x) = x - 3", "f(5)"],
  },
  {
    label: "Đường tròn & Tiếp tuyến",
    seeds: ["(x - 2)^2 + (y + 1)^2 = 16", "y = 0.75x - 2.5"],
  },
  {
    label: "Miền nghiệm Bất phương trình",
    seeds: ["y <= 2x + 3", "y > -0.5x + 1"],
  },
  {
    label: "Thống kê SAT Module 2",
    seeds: ["mean(12, 15, 18, 22, 28)", "median(12, 15, 18, 22, 28)", "nCr(10, 3)"],
  },
];

export function PublicBluebookGraphingCalcPageV53({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  const [presetIdx, setPresetIdx] = useState(0);
  const nativeSafe = isNativeApp();
  const activeSeeds = SAT_PRESETS_V53[presetIdx]?.seeds ?? SAT_PRESETS_V53[0]!.seeds;

  return (
    <div style={{ maxWidth: 1240, margin: "16px auto 36px", padding: "0 14px", display: "flex", flexDirection: "column", gap: 14 }}>
      <div
        style={{
          background: "linear-gradient(135deg, #0f172a, #1e3a8a)",
          color: "#f8fafc",
          borderRadius: 18,
          padding: "16px 20px",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 11.5, fontWeight: 900, color: "#93c5fd", letterSpacing: "0.05em" }}>
            🌎 CÔNG CỤ MIỄN PHÍ 100% · CHUẨN PHÒNG THI DIGITAL SAT BLUEBOOK
          </div>
          <h1 style={{ margin: "4px 0 4px", fontSize: 20, fontWeight: 900 }}>
            Máy Tính Vẽ Đồ Thị Digital SAT Chuẩn Bluebook (Tích Hợp Sẵn — Không Cần Đăng Nhập)
          </h1>
          <p style={{ margin: 0, fontSize: 13, color: "#cbd5e1" }}>
            Hỗ trợ trọn vẹn: hàm số chéo <code>f(x)</code>, bảng dữ liệu <code>(x₁, y₁)</code> &amp; hồi quy <code>y₁ ~ m·x₁ + b</code>, phương trình ẩn đường tròn, bất phương trình 2 biến, thống kê <code>mean/median/stdev/nCr</code> và chuyển đổi phân số tối giản <code>[a/b]</code>.
          </p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            onClick={() => onNavigate("/digital-sat")}
            style={{
              padding: "9px 15px",
              borderRadius: 10,
              border: "none",
              background: "#38bdf8",
              color: "#082f49",
              fontWeight: 900,
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            🎯 Vào Phòng Thi Digital SAT 2 Module →
          </button>
          {!nativeSafe ? (
            <button
              type="button"
              onClick={() => onNavigate("/bang-gia")}
              style={{
                padding: "9px 14px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.3)",
                background: "transparent",
                color: "#ffffff",
                fontWeight: 800,
                fontSize: 12.5,
                cursor: "pointer",
              }}
            >
              Xem Bộ 20 Đề SAT 750–800
            </button>
          ) : null}
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <span style={{ fontSize: 12.5, fontWeight: 800, color: "#334155" }}>Nạp nhanh mẫu bài SAT thực chiến:</span>
        {SAT_PRESETS_V53.map((p, idx) => (
          <button
            key={p.label}
            type="button"
            onClick={() => setPresetIdx(idx)}
            style={{
              padding: "6px 12px",
              borderRadius: 999,
              border: idx === presetIdx ? "1.5px solid #2563eb" : "1px solid #cbd5e1",
              background: idx === presetIdx ? "#dbeafe" : "#ffffff",
              color: idx === presetIdx ? "#1d4ed8" : "#334155",
              fontSize: 12.5,
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div
        style={{
          height: 620,
          borderRadius: 16,
          overflow: "hidden",
          border: "1.5px solid #cbd5e1",
          boxShadow: "0 12px 32px rgba(15, 23, 42, 0.08)",
          background: "#ffffff",
        }}
      >
        <SatZeroCostGraphingCalc key={`preset-${presetIdx}`} seedExpressions={activeSeeds} />
      </div>
    </div>
  );
}

// ============================================================================
// B1. TRANG QUÉT MÃ QR ĐỀ GIẤY HẸN GIỜ MỞ ĐÁP ÁN & VIDEO GIẢI (/s/:code)
// ============================================================================
export function PublicTeacherExamQrUnlockPageV53({
  code,
  onNavigate,
}: {
  code: string;
  onNavigate: (path: string) => void;
}) {
  const [sheet, setSheet] = useState<any | null>(null);
  const [err, setErr] = useState<string>("");
  const nativeSafe = isNativeApp();

  useEffect(() => {
    let alive = true;
    fetchJsonV53(`/api/v53/exam-qr/${encodeURIComponent(code)}`)
      .then((d) => {
        if (alive) setSheet(d);
      })
      .catch((e) => {
        if (alive) setErr(e?.message || "Không tìm thấy phiếu QR đề thi.");
      });
    return () => {
      alive = false;
    };
  }, [code]);

  useEffect(() => {
    if (!sheet || sheet.unlocked) return;
    const t = setInterval(() => {
      setSheet((prev: any) => {
        if (!prev || prev.unlocked) return prev;
        const nextRem = Math.max(0, Number(prev.remainingSec || 0) - 1);
        if (nextRem === 0) {
          fetchJsonV53(`/api/v53/exam-qr/${encodeURIComponent(code)}`)
            .then((fresh) => setSheet(fresh))
            .catch(() => {});
        }
        return { ...prev, remainingSec: nextRem };
      });
    }, 1000);
    return () => clearInterval(t);
  }, [sheet?.unlocked, code]);

  if (err) {
    return (
      <div style={{ maxWidth: 680, margin: "32px auto", padding: 24, background: "#fff", borderRadius: 16, border: "1px solid #e2e8f0" }}>
        <h2 style={{ marginTop: 0 }}>Mã QR đề thi chưa kích hoạt</h2>
        <p>{err}</p>
        <button type="button" onClick={() => onNavigate("/")} style={{ padding: "9px 16px", borderRadius: 10, border: "none", background: "#0f172a", color: "#fff", fontWeight: 800, cursor: "pointer" }}>
          Về Trang chủ Học Gì Học Đi
        </button>
      </div>
    );
  }

  if (!sheet) {
    return <div style={{ maxWidth: 680, margin: "36px auto", padding: 24, textAlign: "center", fontWeight: 700 }}>Đang tải dữ liệu Mã QR đề thi #{code}...</div>;
  }

  const mins = Math.floor((sheet.remainingSec || 0) / 60);
  const secs = (sheet.remainingSec || 0) % 60;

  return (
    <div style={{ maxWidth: 920, margin: "20px auto 40px", padding: "0 14px", display: "flex", flexDirection: "column", gap: 16 }}>
      <section style={{ background: "linear-gradient(135deg, #0f172a, #1e293b)", color: "#fff", borderRadius: 18, padding: "20px 22px" }}>
        <div style={{ fontSize: 12, fontWeight: 850, color: "#6ee7b7" }}>
          📄 ĐỀ IN CÓ MÃ QR VIDEO CHỮA BÀI · {sheet.schoolName} · MÃ ĐỀ {sheet.versionCode}
        </div>
        <h1 style={{ margin: "6px 0 6px", fontSize: 21, fontWeight: 900 }}>{sheet.examTitle}</h1>
        <div style={{ fontSize: 13, color: "#cbd5e1" }}>
          {sheet.gradeLabel} · Giáo viên phụ trách: <b>{sheet.teacherName}</b> · Lượt cả lớp đã quét: <b>{sheet.scansCount}</b>
        </div>
      </section>

      {!sheet.unlocked ? (
        <section
          style={{
            background: "#fffbeb",
            border: "2px solid #f59e0b",
            borderRadius: 18,
            padding: "22px 24px",
            textAlign: "center",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 900, color: "#b45309" }}>🔒 CHẾ ĐỘ CHỐNG GIAN LẬN TRONG GIỜ KIỂM TRA</div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: "#78350f" }}>
            Đáp án &amp; Video giải chi tiết 1080p sẽ tự động mở sau {mins} phút {String(secs).padStart(2, "0")} giây
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: "#92400e" }}>
            Giáo viên đã hẹn giờ mở khóa đúng thời điểm thu bài ({new Date(sheet.unlockAtMs).toLocaleTimeString("vi-VN")}). Em hãy giữ trang này để xem ngay Video thầy chữa từng câu sau khi nộp bài nhé!
          </p>
        </section>
      ) : (
        <section style={{ background: "#ffffff", border: "1px solid #cbd5e1", borderRadius: 18, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 17.5, fontWeight: 900, color: "#0f172a" }}>
              ✅ Đã hết giờ thu bài — Bảng Đáp Án &amp; Video Chữa Chi Tiết Từng Câu
            </h2>
            {!nativeSafe ? (
              <button
                type="button"
                onClick={() => onNavigate("/?tripwire=1")}
                style={{ padding: "8px 14px", borderRadius: 10, border: "none", background: "#fbbf24", color: "#0f172a", fontWeight: 900, fontSize: 12.5, cursor: "pointer" }}
              >
                ⚡ Mở Vé 7 Ngày 39.000đ · Xem trọn 20.000 Video
              </button>
            ) : null}
          </div>
          <div style={{ display: "grid", gap: 10 }}>
            {(sheet.items || []).map((it: any) => (
              <div
                key={it.index}
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: 13,
                  padding: "12px 14px",
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <div style={{ flex: "1 1 360px" }}>
                  <div style={{ fontSize: 12, fontWeight: 850, color: "#047857" }}>
                    Câu {it.index} · {it.lesson} · Đáp án chuẩn: <span style={{ background: "#dcfce7", padding: "2px 8px", borderRadius: 6 }}>{it.answerText}</span>
                  </div>
                  <div style={{ fontSize: 13.5, color: "#1e293b", marginTop: 4 }}>{it.promptPreview}</div>
                </div>
                {it.seoPath ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(it.seoPath)}
                    style={{ padding: "8px 13px", borderRadius: 10, border: "none", background: "#059669", color: "#fff", fontWeight: 850, fontSize: 12.5, cursor: "pointer" }}
                  >
                    🎬 Xem Video Giải &amp; Luyện Câu Đổi Số →
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ============================================================================
// B2. TRANG GHÉP GÓI ĐÔI BẠN CÙNG LỚP 24H QUA ZALO (/ghep-doi/:code)
// ============================================================================
export function PublicDuoSplitPayMatchPageV53({
  code,
  onNavigate,
}: {
  code: string;
  onNavigate: (path: string) => void;
}) {
  const [duo, setDuo] = useState<any | null>(null);
  const [partnerName, setPartnerName] = useState("");
  const [joining, setJoining] = useState(false);
  const [err, setErr] = useState("");
  const nativeSafe = isNativeApp();

  useEffect(() => {
    fetchJsonV53(`/api/v53/duo-match/${encodeURIComponent(code)}`)
      .then((d) => setDuo(d))
      .catch((e) => setErr(e?.message || "Không tìm thấy phòng ghép đôi."));
  }, [code]);

  if (nativeSafe) {
    return (
      <div style={{ maxWidth: 620, margin: "32px auto", padding: 20, background: "#fff", borderRadius: 16 }}>
        <h3>Phòng học nhóm đôi #{code}</h3>
        <p>Hãy mở liên kết này trên trình duyệt Web máy tính hoặc điện thoại để quản lý thông tin nhóm học tập.</p>
      </div>
    );
  }

  if (err) {
    return (
      <div style={{ maxWidth: 640, margin: "32px auto", padding: 22, background: "#fff", borderRadius: 16, border: "1px solid #e2e8f0" }}>
        <h3>Không tìm thấy phòng ghép Gói Đôi #{code}</h3>
        <p>{err}</p>
        <button type="button" onClick={() => onNavigate("/bang-gia")} style={{ padding: "9px 15px", borderRadius: 10, border: "none", background: "#0f172a", color: "#fff", fontWeight: 800, cursor: "pointer" }}>
          Xem Bảng Giá Gói Đôi
        </button>
      </div>
    );
  }

  if (!duo) {
    return <div style={{ maxWidth: 640, margin: "36px auto", textAlign: "center", fontWeight: 700 }}>Đang tải phòng ghép Gói Đôi #{code}...</div>;
  }

  const hrsLeft = Math.floor((duo.remainingSec || 0) / 3600);
  const minsLeft = Math.floor(((duo.remainingSec || 0) % 3600) / 60);

  return (
    <div style={{ maxWidth: 860, margin: "20px auto 40px", padding: "0 14px", display: "flex", flexDirection: "column", gap: 16 }}>
      <section style={{ background: "linear-gradient(135deg, #064e3b, #0f172a)", color: "#fff", borderRadius: 20, padding: "22px 24px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 16, alignItems: "center" }}>
        <div style={{ flex: "1 1 440px" }}>
          <span style={{ background: "#10b981", color: "#052e16", padding: "3px 10px", borderRadius: 999, fontSize: 11.5, fontWeight: 900 }}>
            🤝 GHÉP GÓI ĐÔI BẠN CÙNG LỚP 24H · MÃ PHÒNG #{duo.code}
          </span>
          <h1 style={{ margin: "8px 0 6px", fontSize: 22, fontWeight: 900 }}>
            {duo.creatorName} rủ bạn ghép {duo.courseTitle}
          </h1>
          <p style={{ margin: 0, fontSize: 13.5, color: "#d1fae5" }}>
            Giá mua lẻ: <s>{Number(duo.soloPriceVnd).toLocaleString("vi-VN")}đ/bạn</s> → Ghép đôi chỉ còn{" "}
            <strong style={{ color: "#fde047", fontSize: 17 }}>{Number(duo.halfPriceVnd).toLocaleString("vi-VN")}đ/bạn</strong>{" "}
            (Tiết kiệm ngay {Number(duo.savedPerStudentVnd).toLocaleString("vi-VN")}đ mỗi bạn · 2 tài khoản riêng độc lập · Còn {hrsLeft}h {minsLeft}p).
          </p>
        </div>
        <div
          style={{ background: "#ffffff", padding: 10, borderRadius: 14, textAlign: "center" }}
          dangerouslySetInnerHTML={{ __html: duo.inviteQrSvg || "" }}
        />
      </section>

      <section style={{ background: "#ffffff", border: "1.5px solid #cbd5e1", borderRadius: 18, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: 12 }}>
          <div style={{ padding: 14, borderRadius: 13, background: "#f0fdf4", border: "1.5px solid #86efac" }}>
            <div style={{ fontSize: 12, fontWeight: 850, color: "#15803d" }}>SUẤT 1 · NGƯỜI MỞ PHÒNG</div>
            <div style={{ fontSize: 16, fontWeight: 900, color: "#0f172a", marginTop: 3 }}>{duo.creatorName}</div>
            <div style={{ fontSize: 13, color: "#334155", marginTop: 4 }}>
              Phần đóng: <b>{Number(duo.halfPriceVnd).toLocaleString("vi-VN")}đ</b> · Nội dung CK: <code>{duo.transferMemoA}</code>
            </div>
          </div>

          <div style={{ padding: 14, borderRadius: 13, background: duo.partnerName ? "#f0fdf4" : "#eff6ff", border: `1.5px solid ${duo.partnerName ? "#86efac" : "#93c5fd"}` }}>
            <div style={{ fontSize: 12, fontWeight: 850, color: duo.partnerName ? "#15803d" : "#1d4ed8" }}>
              SUẤT 2 · {duo.partnerName ? "ĐÃ GHÉP THÀNH CÔNG" : "ĐANG CHỜ BẠN CÙNG LỚP"}
            </div>
            {duo.partnerName ? (
              <>
                <div style={{ fontSize: 16, fontWeight: 900, color: "#0f172a", marginTop: 3 }}>{duo.partnerName}</div>
                <div style={{ fontSize: 13, color: "#334155", marginTop: 4 }}>
                  Phần đóng: <b>{Number(duo.halfPriceVnd).toLocaleString("vi-VN")}đ</b> · Nội dung CK: <code>{duo.transferMemoB}</code>
                </div>
              </>
            ) : (
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <input
                  value={partnerName}
                  onChange={(e) => setPartnerName(e.target.value)}
                  placeholder="Nhập tên của bạn để nhận Suất 2..."
                  style={{ flex: 1, padding: "8px 10px", borderRadius: 9, border: "1px solid #94a3b8", fontSize: 13 }}
                />
                <button
                  type="button"
                  disabled={joining}
                  onClick={async () => {
                    setJoining(true);
                    try {
                      const updated = await fetchJsonV53(`/api/v53/duo-match/${encodeURIComponent(duo.code)}/join`, {
                        method: "POST",
                        body: JSON.stringify({ partnerName: partnerName || "Bạn cùng lớp" }),
                      });
                      setDuo(updated);
                      toast.success("Đã ghép Gói Đôi thành công!", "Hai bạn đã khóa mức giá ưu đãi Gói Đôi.");
                    } catch (e: any) {
                      toast.error("Chưa thể ghép", e?.message || "Thử lại sau");
                    } finally {
                      setJoining(false);
                    }
                  }}
                  style={{ padding: "8px 14px", borderRadius: 9, border: "none", background: "#2563eb", color: "#fff", fontWeight: 900, fontSize: 12.5, cursor: "pointer" }}
                >
                  Nhận Suất 2
                </button>
              </div>
            )}
          </div>
        </div>

        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "11px 14px", fontSize: 12.5, color: "#334155" }}>
          🛡️ {duo.walletFallbackPolicy}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <button
            type="button"
            onClick={async () => {
              await copySafeV53(duo.zaloInviteText);
              toast.success("Đã chép tin nhắn mời bạn Zalo!", "Dán gửi cho bạn thân cùng lớp ngay nhé.");
            }}
            style={{ padding: "10px 16px", borderRadius: 11, border: "none", background: "#0284c7", color: "#fff", fontWeight: 900, fontSize: 13, cursor: "pointer" }}
          >
            📲 Sao chép lời mời gửi Zalo cho bạn cùng bàn
          </button>
          <button
            type="button"
            onClick={() => onNavigate("/thanh-toan")}
            style={{ padding: "10px 16px", borderRadius: 11, border: "1px solid #0f172a", background: "#ffffff", color: "#0f172a", fontWeight: 850, fontSize: 13, cursor: "pointer" }}
          >
            Đến Cổng kích hoạt tài khoản →
          </button>
        </div>
      </section>
    </div>
  );
}

// ============================================================================
// B5. PHIẾU BÁO CÁO NĂNG LỰC GỬI ZALO BA/MẸ THANH TOÁN HỘ (/bao-cao-phu-huynh/:token)
// ============================================================================
export function PublicParentDiagnosticReportPageV53({
  token,
  onNavigate,
}: {
  token: string;
  onNavigate: (path: string) => void;
}) {
  const [rep, setRep] = useState<any | null>(null);
  const [pkgKey, setPkgKey] = useState<string>("");
  const [err, setErr] = useState("");
  const nativeSafe = isNativeApp();

  useEffect(() => {
    const q = pkgKey ? `?pkg=${encodeURIComponent(pkgKey)}` : "";
    fetchJsonV53(`/api/v53/parent-report/${encodeURIComponent(token)}${q}`)
      .then((d) => setRep(d))
      .catch((e) => setErr(e?.message || "Không tìm thấy phiếu báo cáo học tập."));
  }, [token, pkgKey]);

  if (err) {
    return (
      <div style={{ maxWidth: 680, margin: "32px auto", padding: 22, background: "#fff", borderRadius: 16 }}>
        <h3>Không tìm thấy Phiếu báo cáo #{token}</h3>
        <p>{err}</p>
      </div>
    );
  }

  if (!rep) {
    return <div style={{ maxWidth: 680, margin: "36px auto", textAlign: "center", fontWeight: 700 }}>Đang tải Phiếu Báo cáo Năng lực cho Phụ huynh...</div>;
  }

  const bandMeta: Record<string, { bg: string; bd: string; fg: string; badge: string }> = {
    green: { bg: "#f0fdf4", bd: "#86efac", fg: "#166534", badge: "Đã vững" },
    yellow: { bg: "#fffbeb", bd: "#fcd34d", fg: "#92400e", badge: "Cần rèn thêm" },
    red: { bg: "#fef2f2", bd: "#fca5a5", fg: "#991b1b", badge: "Lỗ hổng ưu tiên bù" },
  };

  return (
    <div style={{ maxWidth: 940, margin: "20px auto 44px", padding: "0 14px", display: "flex", flexDirection: "column", gap: 16 }}>
      <section style={{ background: "linear-gradient(135deg, #0f172a, #1e3a8a)", color: "#fff", borderRadius: 20, padding: "22px 24px" }}>
        <div style={{ fontSize: 12, fontWeight: 850, color: "#93c5fd", letterSpacing: "0.04em" }}>
          📊 PHIẾU BÁO CÁO CHẨN ĐOÁN NĂNG LỰC TOÁN THPT GỬI QUÝ PHỤ HUYNH · MÃ #{rep.token}
        </div>
        <h1 style={{ margin: "6px 0 6px", fontSize: 22, fontWeight: 900 }}>
          Học sinh: {rep.studentName} ({rep.gradeLabel}) — Mức sẵn sàng hiện tại: {rep.readinessPercent}%
        </h1>
        <p style={{ margin: 0, fontSize: 13.5, color: "#dbeafe" }}>
          Mục tiêu kỳ thi: <b>{rep.targetExamLabel}</b> · Cam kết kỷ luật tự học: <b>{rep.weeklyCommitment}</b>
        </p>
      </section>

      <section style={{ background: "#ffffff", border: "1px solid #cbd5e1", borderRadius: 18, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: "#0f172a" }}>
          1. Bản đồ Điểm mạnh &amp; Lỗ hổng Kiến thức cần lấp ngay
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10 }}>
          {(rep.topics || []).map((t: any, idx: number) => {
            const st = bandMeta[t.band] ?? bandMeta.yellow!;
            return (
              <div key={idx} style={{ background: st.bg, border: `1.5px solid ${st.bd}`, borderRadius: 13, padding: "12px 14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                  <span style={{ fontSize: 11.5, fontWeight: 900, color: st.fg }}>{st.badge}</span>
                  <strong style={{ fontSize: 14, color: st.fg }}>{t.masteryPercent}%</strong>
                </div>
                <div style={{ fontSize: 14, fontWeight: 850, color: "#0f172a", marginTop: 4 }}>{t.topic}</div>
                <div style={{ fontSize: 12.5, color: "#475569", marginTop: 3 }}>{t.note}</div>
              </div>
            );
          })}
        </div>
      </section>

      {!nativeSafe ? (
        <section style={{ background: "#ffffff", border: "2px solid #0284c7", borderRadius: 18, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: "#0f172a" }}>
            2. Lộ trình Học &amp; Luyện Đề Cả Năm Đề Xuất Cho Con (Quý Phụ huynh chọn gói phù hợp)
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
            {(rep.availablePackages || []).map((p: any) => {
              const active = p.key === rep.selectedPackage?.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPkgKey(p.key)}
                  style={{
                    textAlign: "left",
                    padding: "12px 13px",
                    borderRadius: 13,
                    border: active ? "2px solid #0284c7" : "1px solid #cbd5e1",
                    background: active ? "#f0f9ff" : "#ffffff",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 850, color: "#0f172a" }}>{p.title}</div>
                  <div style={{ marginTop: 6, fontSize: 16, fontWeight: 900, color: "#0369a1" }}>
                    {Number(p.priceVnd).toLocaleString("vi-VN")}đ{" "}
                    <s style={{ fontSize: 12, color: "#94a3b8", fontWeight: 600 }}>{Number(p.listPriceVnd).toLocaleString("vi-VN")}đ</s>
                  </div>
                </button>
              );
            })}
          </div>

          <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 14, padding: "14px 16px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 16, alignItems: "center" }}>
            <div style={{ flex: "1 1 420px", fontSize: 13, color: "#334155", lineHeight: 1.55 }}>
              <div style={{ fontWeight: 900, color: "#0f172a", fontSize: 14.5 }}>
                🏛️ Đơn vị cung cấp chính danh: {rep.legalSeller?.legalName}
              </div>
              <div>
                Giấy chứng nhận ĐKHKD số: <b>{rep.legalSeller?.registrationNumber}</b> · Nơi cấp: <b>{rep.legalSeller?.issuedBy}</b> (cấp ngày {rep.legalSeller?.issueDate})
              </div>
              <div>
                Hotline hỗ trợ Phụ huynh: <b>{rep.legalSeller?.contactPhone}</b> · Nội dung chuyển khoản tự động mở khóa:{" "}
                <code style={{ background: "#e0f2fe", padding: "2px 7px", borderRadius: 6, fontWeight: 900 }}>{rep.payment?.transferMemo}</code>
              </div>
              <div style={{ marginTop: 8 }}>
                <button
                  type="button"
                  onClick={() => onNavigate("/thanh-toan")}
                  style={{ padding: "9px 16px", borderRadius: 10, border: "none", background: "#0284c7", color: "#fff", fontWeight: 900, fontSize: 13, cursor: "pointer" }}
                >
                  Mở trang Thanh toán VietQR Chính thức ({Number(rep.selectedPackage?.priceVnd || 0).toLocaleString("vi-VN")}đ) →
                </button>
              </div>
            </div>
            {rep.payment?.vietQrSvg ? (
              <div style={{ textAlign: "center", background: "#fff", padding: 10, borderRadius: 12, border: "1px solid #cbd5e1" }}>
                <div dangerouslySetInnerHTML={{ __html: rep.payment.vietQrSvg }} />
                <small style={{ fontSize: 11, fontWeight: 800, color: "#0369a1" }}>Quét VietQR Napas 24/7</small>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  );
}

// ============================================================================
// B3 + B2 + B5. THANH NHẮC KHẤU TRỪ VÍ 39K & ĐÒN BẨY GHÉP ĐÔI / GỬI PHỤ HUYNH
// ============================================================================
export function StorefrontGrowthActionStripV53({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  const nativeSafe = isNativeApp();
  const [nudge, setNudge] = useState<any | null>(null);
  const [busy, setBusy] = useState<"" | "duo" | "parent">("");

  useEffect(() => {
    if (nativeSafe) return;
    let actMs = 0;
    try {
      actMs = Number(window.localStorage.getItem("hghd_tripwire_39k_activated_ms") || "0");
    } catch {
      actMs = 0;
    }
    const qs = actMs > 0 ? `?activatedAtMs=${actMs}` : "";
    fetchJsonV53(`/api/v53/wallet-nudge${qs}`)
      .then((d) => {
        if (d?.hasActiveWallet) setNudge(d);
      })
      .catch(() => {});
  }, [nativeSafe]);

  if (nativeSafe) return null;

  return (
    <div style={{ maxWidth: 1160, margin: "10px auto 14px", padding: "0 14px", display: "flex", flexDirection: "column", gap: 10 }}>
      {nudge?.hasActiveWallet ? (
        <div
          style={{
            background: nudge.urgencyStage === "final_6h_critical" ? "linear-gradient(135deg, #7f1d1d, #991b1b)" : "linear-gradient(135deg, #1e293b, #0f766e)",
            color: "#ffffff",
            borderRadius: 15,
            padding: "12px 16px",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
          }}
        >
          <div style={{ flex: "1 1 480px" }}>
            <div style={{ fontSize: 13.5, fontWeight: 900, color: "#fde047" }}>{nudge.bannerHeadline}</div>
            <div style={{ fontSize: 12.5, color: "#e2e8f0", marginTop: 2 }}>{nudge.bannerSubtext}</div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("/thanh-toan")}
            style={{ padding: "8px 14px", borderRadius: 10, border: "none", background: "#fbbf24", color: "#0f172a", fontWeight: 900, fontSize: 12.5, cursor: "pointer" }}
          >
            Khấu trừ 39.000đ · Chỉ bù {Number(nudge.netPayableVnd).toLocaleString("vi-VN")}đ →
          </button>
        </div>
      ) : null}

      <div
        style={{
          background: "#f8fafc",
          border: "1px solid #cbd5e1",
          borderRadius: 15,
          padding: "10px 14px",
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
        }}
      >
        <span style={{ fontSize: 12.5, fontWeight: 850, color: "#0f172a" }}>
          🚀 Tiện ích mới V5.3: Máy tính Đồ thị SAT Bluebook miễn phí · Ghép đôi bạn cùng lớp tiết kiệm 30k–40k/bạn · Gửi phiếu năng lực nhờ Ba/Mẹ mở gói
        </span>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            onClick={() => onNavigate("/may-tinh-do-thi")}
            style={{ padding: "7px 12px", borderRadius: 9, border: "1px solid #2563eb", background: "#eff6ff", color: "#1d4ed8", fontWeight: 850, fontSize: 12, cursor: "pointer" }}
          >
            📈 Máy tính Đồ thị SAT Bluebook
          </button>
          <button
            type="button"
            disabled={busy === "duo"}
            onClick={async () => {
              setBusy("duo");
              try {
                const d = await fetchJsonV53("/api/v53/duo-match/create", {
                  method: "POST",
                  body: JSON.stringify({ courseKey: "tn", creatorName: "Bạn cùng lớp" }),
                });
                await copySafeV53(d.zaloInviteText);
                toast.success("Đã tạo phòng Ghép Gói Đôi 24h!", "Đã sao chép link mời bạn Zalo.");
                onNavigate(d.invitePath);
              } catch {
              } finally {
                setBusy("");
              }
            }}
            style={{ padding: "7px 12px", borderRadius: 9, border: "1px solid #059669", background: "#ecfdf5", color: "#047857", fontWeight: 850, fontSize: 12, cursor: "pointer" }}
          >
            🤝 Ghép Gói Đôi Zalo (169k/bạn)
          </button>
          <button
            type="button"
            disabled={busy === "parent"}
            onClick={async () => {
              setBusy("parent");
              try {
                const rep = await fetchJsonV53("/api/v53/parent-report/create", {
                  method: "POST",
                  body: JSON.stringify({ recommendedPkgKey: "combo_tn_hsca" }),
                });
                await copySafeV53(rep.zaloToParentText);
                toast.success("Đã tạo Phiếu Báo cáo gửi Ba/Mẹ!", "Đã chép sẵn lời nhắn Zalo lễ phép gửi Phụ huynh.");
                onNavigate(rep.reportPath);
              } catch {
              } finally {
                setBusy("");
              }
            }}
            style={{ padding: "7px 12px", borderRadius: 9, border: "1px solid #0284c7", background: "#f0f9ff", color: "#0369a1", fontWeight: 850, fontSize: 12, cursor: "pointer" }}
          >
            👨‍👩‍👧 Tạo Phiếu gửi Zalo Ba/Mẹ
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// B4. MÁY TÍNH CASIO BẤM SONG SONG & CHUỖI LƯỚT 5 CÂU BẪY CÙNG BÀI TRÊN /cau-hoi/:slug
// ============================================================================
export function InlineVideoCasioToggleButtonV53({
  active,
  onToggle,
  onNavigateGraphCalc,
}: {
  active: boolean;
  onToggle: () => void;
  onNavigateGraphCalc: () => void;
}) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      <button
        type="button"
        onClick={onToggle}
        style={{
          padding: "6px 12px",
          borderRadius: 999,
          border: active ? "1.5px solid #fde047" : "1px solid rgba(255,255,255,0.28)",
          background: active ? "#fbbf24" : "rgba(255,255,255,0.12)",
          color: active ? "#0f172a" : "#f8fafc",
          fontSize: 12,
          fontWeight: 850,
          cursor: "pointer",
        }}
      >
        {active ? "✖ Thu gọn Casio song song" : "🖩 Bấm Casio fx-580 / fx-880 song song với Video"}
      </button>
      <button
        type="button"
        onClick={onNavigateGraphCalc}
        style={{
          padding: "6px 11px",
          borderRadius: 999,
          border: "1px solid rgba(147,197,253,0.45)",
          background: "rgba(30,58,138,0.45)",
          color: "#bfdbfe",
          fontSize: 11.5,
          fontWeight: 800,
          cursor: "pointer",
        }}
      >
        📈 Đồ thị Bluebook
      </button>
    </div>
  );
}

export function SideBySideCasioPanelV53() {
  const [model, setModel] = useState<"580" | "880">("580");
  const src = model === "880" ? "/casio-880/index.html?embed=seo" : "/casio-580/index.html?embed=seo";
  return (
    <div
      style={{
        background: "#020617",
        border: "1px solid rgba(148,163,184,0.35)",
        borderRadius: 14,
        padding: 10,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
        <div style={{ display: "flex", gap: 6 }}>
          {(["580", "880"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setModel(m)}
              style={{
                padding: "4px 10px",
                borderRadius: 7,
                border: "none",
                background: model === m ? "#10b981" : "rgba(255,255,255,0.12)",
                color: model === m ? "#052e16" : "#e2e8f0",
                fontWeight: 900,
                fontSize: 11.5,
                cursor: "pointer",
              }}
            >
              fx-{m === "580" ? "580VN X" : "880BTG"}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => openCasioDrawer({ model })}
          style={{
            padding: "4px 9px",
            borderRadius: 7,
            border: "1px solid rgba(255,255,255,0.25)",
            background: "transparent",
            color: "#cbd5e1",
            fontSize: 11,
            fontWeight: 750,
            cursor: "pointer",
          }}
        >
          Mở ngăn nổi
        </button>
      </div>
      <iframe
        title={`Casio fx-${model}`}
        src={src}
        style={{ width: "100%", height: 390, border: 0, borderRadius: 10, background: "#0f172a" }}
      />
    </div>
  );
}

export function SameLessonTrapReelSectionV53({
  questionId,
  lesson,
  onNavigate,
}: {
  questionId: number;
  lesson: string;
  onNavigate: (path: string) => void;
}) {
  const [items, setItems] = useState<any[]>([]);

  useEffect(() => {
    if (!questionId) return;
    let alive = true;
    fetchJsonV53(`/api/v53/trap-reel/${questionId}`)
      .then((d) => {
        if (alive && Array.isArray(d?.items)) setItems(d.items);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [questionId]);

  if (!items.length) return null;

  return (
    <section
      aria-label="Chuỗi lướt 5 câu bẫy cùng bài"
      style={{
        background: "linear-gradient(135deg, #0f172a, #1e293b)",
        color: "#f8fafc",
        borderRadius: 18,
        padding: "16px 18px",
        display: "flex",
        flexDirection: "column",
        gap: 11,
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div>
          <span style={{ fontSize: 11, fontWeight: 900, color: "#fbbf24", letterSpacing: "0.04em" }}>
            🎞️ CHUỖI LƯỚT NHANH 5 CÂU HAY BẪY CÙNG BÀI ({lesson})
          </span>
          <h2 style={{ margin: "2px 0 0", fontSize: 16, fontWeight: 900 }}>
            Lướt tiếp câu tiếp theo để nắm trọn mọi góc bẫy của chuyên đề này
          </h2>
        </div>
        <button
          type="button"
          onClick={() => onNavigate(items[0]!.path)}
          style={{
            padding: "7px 14px",
            borderRadius: 999,
            border: "none",
            background: "#10b981",
            color: "#052e16",
            fontWeight: 900,
            fontSize: 12.5,
            cursor: "pointer",
          }}
        >
          ▶ Lướt sang Câu bẫy kế tiếp →
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>
        {items.map((it, idx) => (
          <a
            key={it.questionId}
            href={it.path}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(it.path);
            }}
            style={{
              textDecoration: "none",
              color: "inherit",
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(148,163,184,0.28)",
              borderRadius: 12,
              padding: "11px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 5,
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 850, color: "#6ee7b7" }}>
              #{idx + 1} · {it.levelLabel}
            </span>
            <span style={{ fontSize: 12.5, fontWeight: 700, lineHeight: 1.4, color: "#f1f5f9" }}>
              {it.plainPreview}
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
