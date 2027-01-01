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
function getOrCreateDeviceSessionV54(): string {
  try {
    const key = "hghd_device_session_v54";
    const cur = window.localStorage.getItem(key);
    if (cur && cur.length >= 6) return cur;
    const next = "DEV_" + Math.random().toString(36).slice(2, 10).toUpperCase();
    window.localStorage.setItem(key, next);
    return next;
  } catch {
    return "DEV_GUEST";
  }
}

// Bộ đọc OMR Phiếu Trả Lời Chuẩn Bộ GD&ĐT (tỷ lệ 2328x3381 của mẫu gốc Bộ GD&ĐT) ngay trên trình duyệt Web (<canvas>)
async function scanOfficialBoGddtPhotoInBrowserV54(
  file: File,
  expectedItems: any[],
): Promise<{
  sbd8: string;
  examVersion4: string;
  part1: Record<string, string>;
  part2: Record<string, string>;
  part3: Record<string, string>;
  detectedCount: number;
}> {
  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Không đọc được tệp ảnh phiếu."));
      el.src = imgUrl;
    });

    const W = 1164;
    const H = 1690;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Trình duyệt không hỗ trợ Canvas OMR.");
    ctx.drawImage(img, 0, 0, W, H);
    const { data } = ctx.getImageData(0, 0, W, H);

    // Đọc độ đậm trung bình vùng tâm ô tròn (0 = trắng, 255 = tô chì đen đậm)
    const sampleDarkness = (normX: number, normY: number): number => {
      const cx = Math.round(normX * W);
      const cy = Math.round(normY * H);
      const r = 6;
      let sum = 0;
      let cnt = 0;
      for (let dy = -r; dy <= r; dy += 1) {
        for (let dx = -r; dx <= r; dx += 1) {
          if (dx * dx + dy * dy > r * r) continue;
          const x = Math.min(W - 1, Math.max(0, cx + dx));
          const y = Math.min(H - 1, Math.max(0, cy + dy));
          const idx = (y * W + x) * 4;
          const lum = 0.299 * (data[idx] ?? 255) + 0.587 * (data[idx + 1] ?? 255) + 0.114 * (data[idx + 2] ?? 255);
          sum += 255 - lum;
          cnt += 1;
        }
      }
      return cnt > 0 ? sum / cnt : 0;
    };

    const ORIG_W = 2328;
    const ORIG_H = 3381;
    const digitRowsY = [330.5, 398.5, 466.5, 534.6, 603.4, 671.5, 739.5, 807.5, 875.5, 943.5];

    // 7. Số báo danh (8 cột)
    const sbdColsX = [1593.5, 1641.5, 1689.5, 1737.5, 1784.5, 1830.5, 1878.5, 1925.5];
    let sbdDigits = "";
    for (const colX of sbdColsX) {
      let bestD = -1;
      let bestVal = 42;
      digitRowsY.forEach((rowY, d) => {
        const v = sampleDarkness(colX / ORIG_W, rowY / ORIG_H);
        if (v > bestVal) {
          bestVal = v;
          bestD = d;
        }
      });
      if (bestD >= 0) sbdDigits += String(bestD);
    }

    // 8. Mã đề thi (4 cột)
    const madeColsX = [2043.5, 2091.5, 2138.5, 2184.5];
    let madeDigits = "";
    for (const colX of madeColsX) {
      let bestD = -1;
      let bestVal = 42;
      digitRowsY.forEach((rowY, d) => {
        const v = sampleDarkness(colX / ORIG_W, rowY / ORIG_H);
        if (v > bestVal) {
          bestVal = v;
          bestD = d;
        }
      });
      if (bestD >= 0) madeDigits += String(bestD);
    }

    // PHẦN I: 40 câu (4 khối x 10 hàng)
    const p1ColsX = [
      [267.5, 370.5, 472.0, 572.5],
      [777.5, 879.5, 981.5, 1082.5],
      [1286.5, 1388.5, 1490.5, 1591.5],
      [1797.5, 1899.5, 2001.5, 2100.5],
    ];
    const p1RowsY = [1280.3, 1332.5, 1384.5, 1436.6, 1489.5, 1544.5, 1596.6, 1648.8, 1700.8, 1753.5];
    const opts = ["A", "B", "C", "D"];
    const part1: Record<string, string> = {};
    let detectedCount = 0;

    for (let q = 1; q <= 40; q += 1) {
      const blk = Math.floor((q - 1) / 10);
      const r = (q - 1) % 10;
      const xs = p1ColsX[blk]!;
      const y = p1RowsY[r]!;
      let bestOpt = "";
      let bestVal = 45;
      xs.forEach((x, oi) => {
        const v = sampleDarkness(x / ORIG_W, y / ORIG_H);
        if (v > bestVal) {
          bestVal = v;
          bestOpt = opts[oi]!;
        }
      });
      if (bestOpt) {
        part1[String(q)] = bestOpt;
        detectedCount += 1;
      }
    }

    // PHẦN II: 8 câu x 4 ý a,b,c,d (Đúng / Sai)
    const p2PairsX = [
      [267.5, 369.5],
      [473.5, 573.5],
      [779.5, 881.5],
      [983.5, 1084.5],
      [1287.5, 1389.5],
      [1494.5, 1596.5],
      [1799.5, 1901.5],
      [2003.5, 2105.5],
    ];
    const p2RowsY = [2042.2, 2095.1, 2146.5, 2198.9];
    const part2: Record<string, string> = {};
    for (let q = 1; q <= 8; q += 1) {
      const [xD, xS] = p2PairsX[q - 1]!;
      let s = "";
      let hit = false;
      for (let r = 0; r < 4; r += 1) {
        const y = p2RowsY[r]!;
        const vD = sampleDarkness(xD! / ORIG_W, y / ORIG_H);
        const vS = sampleDarkness(xS! / ORIG_W, y / ORIG_H);
        if (Math.max(vD, vS) > 45) {
          s += vD >= vS ? "Đ" : "S";
          hit = true;
        } else {
          s += "";
        }
      }
      if (hit) {
        part2[String(q)] = s;
        detectedCount += 1;
      }
    }

    // PHẦN III: 6 câu x 4 cột x 12 hàng (-, ,, 0..9)
    const p3ColsX = [
      [251.5, 321.5, 392.3, 462.5],
      [577.1, 646.5, 717.4, 787.5],
      [902.5, 972.5, 1043.4, 1113.5],
      [1228.5, 1300.5, 1371.4, 1441.5],
      [1556.5, 1626.5, 1697.4, 1767.5],
      [1882.5, 1951.5, 2022.4, 2092.8],
    ];
    const p3RowsY = [2510.5, 2562.5, 2621.4, 2673.5, 2728.5, 2783.5, 2836.5, 2888.5, 2943.5, 2996.5, 3051.5, 3106.5];
    const p3Syms = ["-", ",", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
    const part3: Record<string, string> = {};
    for (let q = 1; q <= 6; q += 1) {
      const xs = p3ColsX[q - 1]!;
      let token = "";
      xs.forEach((x, ci) => {
        let bestSym = "";
        let bestVal = 45;
        p3RowsY.forEach((y, ri) => {
          if (ri === 0 && ci > 0) return;
          if (ri === 1 && (ci === 0 || ci === 3)) return;
          const v = sampleDarkness(x / ORIG_W, y / ORIG_H);
          if (v > bestVal) {
            bestVal = v;
            bestSym = p3Syms[ri]!;
          }
        });
        token += bestSym;
      });
      if (token) {
        part3[String(q)] = token;
        detectedCount += 1;
      }
    }

    // Ánh xạ sang số thứ tự câu trên đề nếu đề rút gọn
    const mappedP1: Record<string, string> = { ...part1 };
    const mappedP2: Record<string, string> = { ...part2 };
    const mappedP3: Record<string, string> = { ...part3 };
    let p1Seq = 0;
    let p2Seq = 0;
    let p3Seq = 0;
    expectedItems.forEach((it) => {
      const pt = it.part || "I";
      if (pt === "I") {
        p1Seq += 1;
        if (part1[String(p1Seq)]) mappedP1[String(it.index)] = part1[String(p1Seq)]!;
      } else if (pt === "II") {
        p2Seq += 1;
        if (part2[String(p2Seq)]) mappedP2[String(it.index)] = part2[String(p2Seq)]!;
      } else if (pt === "III") {
        p3Seq += 1;
        if (part3[String(p3Seq)]) mappedP3[String(it.index)] = part3[String(p3Seq)]!;
      }
    });

    return {
      sbd8: sbdDigits.length === 8 ? sbdDigits : "",
      examVersion4: madeDigits.length === 4 ? madeDigits : "",
      part1: mappedP1,
      part2: mappedP2,
      part3: mappedP3,
      detectedCount,
    };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

export function PublicTeacherExamQrUnlockPageV53({
  code,
  onNavigate,
}: {
  code: string;
  onNavigate: (path: string) => void;
}) {
  const [sheet, setSheet] = useState<any | null>(null);
  const [err, setErr] = useState<string>("");
  const [studentName, setStudentName] = useState("");
  const [className, setClassName] = useState("");
  const [sbd8, setSbd8] = useState("");
  const [examVersion4, setExamVersion4] = useState("0101");
  const [part1Ans, setPart1Ans] = useState<Record<string, string>>({});
  const [part2Ans, setPart2Ans] = useState<Record<string, string>>({});
  const [part3Ans, setPart3Ans] = useState<Record<string, string>>({});
  const [essayImageName, setEssayImageName] = useState<string>("");
  const [omrPreviewName, setOmrPreviewName] = useState<string>("");
  const [scanningOmr, setScanningOmr] = useState(false);
  const [showSubmitCard, setShowSubmitCard] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<any | null>(null);
  const [backpack, setBackpack] = useState<any | null>(null);
  const [showBackpack, setShowBackpack] = useState(false);
  const [accountLinkInput, setAccountLinkInput] = useState("");
  const [showTeacherPanel, setShowTeacherPanel] = useState(false);
  const [teacherReport, setTeacherReport] = useState<any | null>(null);
  const [teacherTokenInput, setTeacherTokenInput] = useState("");
  const [openedAtMs] = useState(() => Date.now());
  const nativeSafe = isNativeApp();

  const reloadSheet = () => {
    const devId = getOrCreateDeviceSessionV54();
    fetchJsonV53(`/api/v54/exam-qr/${encodeURIComponent(code)}?deviceSessionId=${encodeURIComponent(devId)}`)
      .then((d) => {
        setSheet(d);
        if (d.versionCode) setExamVersion4(String(d.versionCode).padStart(4, "0"));
        if (d.mySubmission) {
          setReceipt(d.mySubmission);
          setShowSubmitCard(false);
        }
      })
      .catch(() =>
        fetchJsonV53(`/api/v53/exam-qr/${encodeURIComponent(code)}`)
          .then((d) => setSheet(d))
          .catch((e) => setErr(e?.message || "Không tìm thấy phiếu QR đề thi.")),
      );
  };

  const loadBackpack = () => {
    const devId = getOrCreateDeviceSessionV54();
    const acc = (() => {
      try { return window.localStorage.getItem("hghd_backpack_acc_v54") || ""; } catch { return ""; }
    })();
    fetchJsonV53(`/api/v54/student-backpack?deviceSessionId=${encodeURIComponent(devId)}&studentAccountKey=${encodeURIComponent(acc)}`)
      .then((bp) => setBackpack(bp))
      .catch(() => {});
  };

  useEffect(() => {
    reloadSheet();
    loadBackpack();
  }, [code]);

  useEffect(() => {
    if (!sheet || sheet.unlocked || sheet.lockMode === "LOCKED" || sheet.lockMode === "SUBMIT_TO_REVEAL") return;
    const t = setInterval(() => {
      setSheet((prev: any) => {
        if (!prev || prev.unlocked) return prev;
        const nextRem = Math.max(0, Number(prev.remainingSec || 0) - 1);
        if (nextRem === 0) reloadSheet();
        return { ...prev, remainingSec: nextRem };
      });
    }, 1000);
    return () => clearInterval(t);
  }, [sheet?.unlocked, sheet?.lockMode, code]);

  const handleScanOmrPhotoOnWeb = async (file: File | undefined) => {
    if (!file) return;
    setScanningOmr(true);
    setOmrPreviewName(file.name);
    try {
      const scanned = await scanOfficialBoGddtPhotoInBrowserV54(file, sheet?.items || []);
      if (scanned.sbd8) setSbd8(scanned.sbd8);
      if (scanned.examVersion4) setExamVersion4(scanned.examVersion4);
      setPart1Ans((prev) => ({ ...prev, ...scanned.part1 }));
      setPart2Ans((prev) => ({ ...prev, ...scanned.part2 }));
      setPart3Ans((prev) => ({ ...prev, ...scanned.part3 }));
      toast.success(
        scanned.detectedCount > 0
          ? `Đã quét ảnh phiếu Bộ GD&ĐT trên Web: tự điền ${scanned.detectedCount} câu! Em kiểm lại rồi bấm Nộp nhé.`
          : "Đã tải ảnh phiếu lên Web! Nếu ảnh chụp thiếu sáng, em có thể tích chọn/chỉnh trực tiếp các ô bên dưới.",
      );
    } catch (e: any) {
      toast.error(e?.message || "Không quét được ảnh phiếu.");
    } finally {
      setScanningOmr(false);
    }
  };

  const handleSubmitAnswers = async () => {
    if (!studentName.trim()) {
      toast.error("Em hãy nhập Họ và tên để nộp bài và chấm điểm nhé!");
      return;
    }
    setSubmitting(true);
    try {
      const devId = getOrCreateDeviceSessionV54();
      const elapsedSec = Math.max(5, Math.round((Date.now() - openedAtMs) / 1000));
      const res = await fetchJsonV53(`/api/v54/exam-qr/${encodeURIComponent(code)}/submit`, {
        method: "POST",
        body: JSON.stringify({
          studentName: studentName.trim(),
          className: className.trim(),
          sbd8: sbd8.trim(),
          examVersion4: examVersion4.trim(),
          deviceSessionId: devId,
          answers: {
            part1: part1Ans,
            part2: part2Ans,
            part3: part3Ans,
            essayImageAttached: Boolean(essayImageName),
          },
          elapsedSec,
        }),
      });
      setReceipt(res);
      setShowSubmitCard(false);
      reloadSheet();
      loadBackpack();
      if (res.scoreVisible) {
        toast.success(`Đã chấm xong trên Web: ${res.totalScore}/10 điểm! Đáp án chi tiết đã mở ngay bên dưới.`);
      } else {
        toast.success("Đã ghi nhận bài nộp! Đề đã tự động ghim vào máy 30 ngày.");
      }
    } catch (e: any) {
      toast.error(e?.message || "Chưa gửi được bài nộp.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitchTeacherLockMode = async (nextMode: string) => {
    if (!teacherTokenInput.trim()) {
      toast.error("Thầy cô vui lòng nhập Mã quản trị Giáo viên (TMT_...) để đổi chế độ QR.");
      return;
    }
    try {
      await fetchJsonV53(`/api/v54/exam-qr/${encodeURIComponent(code)}/lock-control`, {
        method: "POST",
        body: JSON.stringify({
          teacherManageToken: teacherTokenInput.trim(),
          lockMode: nextMode,
        }),
      });
      reloadSheet();
      toast.success(`Đã chuyển phiếu QR sang chế độ: ${nextMode}`);
    } catch (e: any) {
      toast.error(e?.message || "Không đổi được chế độ khóa QR.");
    }
  };

  const handleSavePermanentBackpack = async () => {
    const acc = accountLinkInput.trim();
    if (!acc) {
      toast.error("Em nhập Số điện thoại hoặc Email để lưu vĩnh viễn vào Balo Đề nhé!");
      return;
    }
    try {
      const devId = getOrCreateDeviceSessionV54();
      await fetchJsonV53("/api/v54/student-backpack/save", {
        method: "POST",
        body: JSON.stringify({
          code,
          deviceSessionId: devId,
          studentAccountKey: acc,
          studentName: studentName || receipt?.studentName || "",
          className: className || receipt?.className || "",
        }),
      });
      try { window.localStorage.setItem("hghd_backpack_acc_v54", acc); } catch {}
      loadBackpack();
      toast.success("Đã ghim vĩnh viễn vào Balo Đề Trên Lớp & cộng +2 lượt xem Video 1080p!");
    } catch (e: any) {
      toast.error(e?.message || "Không lưu được vào Balo Đề.");
    }
  };

  const handleLoadTeacherReport = () => {
    setShowTeacherPanel((v) => !v);
    fetchJsonV53(`/api/v54/exam-qr/${encodeURIComponent(code)}/teacher-report?proPreview=1`)
      .then((rep) => setTeacherReport(rep))
      .catch(() => {});
  };

  const togglePart2Sub = (qKey: string, subIdx: number, val: "Đ" | "S") => {
    setPart2Ans((prev) => {
      const cur = (prev[qKey] || "____").padEnd(4, "_").split("");
      cur[subIdx] = cur[subIdx] === val ? "_" : val;
      return { ...prev, [qKey]: cur.join("") };
    });
  };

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
  const isInstantGradeOnSubmit = sheet.lockMode === "SUBMIT_TO_REVEAL" || sheet.lockMode === "OPEN";

  return (
    <div style={{ maxWidth: 960, margin: "20px auto 40px", padding: "0 14px", display: "flex", flexDirection: "column", gap: 16 }}>
      <section style={{ background: "linear-gradient(135deg, #0f172a, #1e293b)", color: "#fff", borderRadius: 18, padding: "20px 22px", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 850, color: "#6ee7b7" }}>
            📄 LINK QR NỘP BÀI &amp; CHẤM ĐIỂM TRÊN WEB · {sheet.schoolName} · MÃ ĐỀ {sheet.versionCode}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <a
              href={`/api/v54/ministry-sheet/${encodeURIComponent(sheet.code)}`}
              target="_blank"
              rel="noreferrer"
              style={{ padding: "6px 12px", borderRadius: 8, background: "#e11d48", color: "#fff", fontSize: 12, fontWeight: 800, textDecoration: "none" }}
            >
              🖨️ In Phiếu Gốc Bộ GD&amp;ĐT 2 Mặt (Đã Gắn QR)
            </a>
            <button
              type="button"
              onClick={() => { setShowBackpack((v) => !v); loadBackpack(); }}
              style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #38bdf8", background: "#0284c7", color: "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
            >
              🎒 Balo Đề Đã Quét ({backpack?.sheets?.length ?? 1})
            </button>
            <button
              type="button"
              onClick={handleLoadTeacherReport}
              style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.28)", background: "transparent", color: "#e2e8f0", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
            >
              📊 Hậu kiểm Giáo viên &amp; Chế độ QR
            </button>
          </div>
        </div>
        <h1 style={{ margin: 0, fontSize: 21, fontWeight: 900 }}>{sheet.examTitle}</h1>
        <div style={{ fontSize: 13, color: "#cbd5e1" }}>
          {sheet.gradeLabel} · Giáo viên: <b>{sheet.teacherName}</b> · Lượt quét: <b>{sheet.scansCount}</b> · Chế độ QR:{" "}
          <b>
            {sheet.lockMode === "SUBMIT_TO_REVEAL"
              ? "⚡ QUÉT & NỘP TRÊN WEB → CHẤM ĐIỂM & XEM ĐÁP ÁN NGAY"
              : sheet.unlocked
                ? "🔓 ĐÃ MỞ ĐÁP ÁN & CHO PHÉP QUÉT NỘP CHẤM ĐIỂM TRÊN WEB"
                : sheet.lockMode === "LOCKED"
                  ? "🔒 KHÓA CỨNG GIỜ KIỂM TRA (0 LỘ ĐÁP ÁN)"
                  : "⏱️ HẸN GIỜ MỞ THEO SERVER"}
          </b>
        </div>
      </section>

      {showBackpack && backpack ? (
        <section style={{ background: "#ecfdf5", border: "1.5px solid #6ee7b7", borderRadius: 16, padding: "16px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: "#065f46" }}>
            🎒 Balo Đề Trên Lớp Đã Quét (Mở xem lại bất cứ lúc nào sau khi tắt máy)
          </div>
          <div style={{ display: "grid", gap: 8 }}>
            {(backpack.sheets || []).map((bp: any) => (
              <div key={bp.code} style={{ background: "#fff", border: "1px solid #a7f3d0", borderRadius: 10, padding: "10px 12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 13.5 }}>{bp.examTitle} (Mã {bp.examVersion4})</div>
                  <div style={{ fontSize: 12, color: "#475569" }}>
                    {bp.teacherName} · {bp.isPermanent ? "Đã lưu vĩnh viễn" : "Ghim tạm 30 ngày trên máy"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(bp.sharePath)}
                  style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: "#059669", color: "#fff", fontWeight: 800, fontSize: 12, cursor: "pointer" }}
                >
                  {bp.totalScore !== null ? `${bp.totalScore}/10 đ · Xem lại` : "Mở đề"}
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {showTeacherPanel && teacherReport ? (
        <section style={{ background: "#ffffff", border: "2px solid #1e3a8a", borderRadius: 16, padding: "16px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div style={{ fontSize: 16, fontWeight: 900, color: "#1e3a8a" }}>
              📊 Phễu Hậu Kiểm 4 Nấc Của Giáo Viên · Điểm TB: {teacherReport.averageScore}/10
            </div>
            <a
              href={`/api/v54/exam-qr/${encodeURIComponent(sheet.code)}/export.xlsx`}
              style={{ padding: "8px 14px", borderRadius: 9, background: "#15803d", color: "#fff", fontWeight: 800, fontSize: 12.5, textDecoration: "none" }}
            >
              📥 Tải Sổ Điểm Lớp (.xlsx Chuẩn Excel)
            </a>
          </div>

          <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 11, padding: "10px 12px", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <input
              value={teacherTokenInput}
              onChange={(e) => setTeacherTokenInput(e.target.value)}
              placeholder="Mã quản trị GV (TMT_...)"
              style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid #94a3b8", fontSize: 12.5, minWidth: 190 }}
            />
            <button type="button" onClick={() => handleSwitchTeacherLockMode("LOCKED")} style={{ padding: "7px 11px", borderRadius: 8, border: "none", background: "#b45309", color: "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>
              🔒 Khóa kín giờ thi
            </button>
            <button type="button" onClick={() => handleSwitchTeacherLockMode("SUBMIT_TO_REVEAL")} style={{ padding: "7px 11px", borderRadius: 8, border: "none", background: "#0284c7", color: "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>
              ⚡ Nộp xong chấm &amp; mở đáp án luôn
            </button>
            <button type="button" onClick={() => handleSwitchTeacherLockMode("OPEN")} style={{ padding: "7px 11px", borderRadius: 8, border: "none", background: "#15803d", color: "#fff", fontSize: 12, fontWeight: 800, cursor: "pointer" }}>
              🔓 Mở công khai ngay
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
            <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 10, padding: 10 }}>
              <div style={{ fontSize: 11.5, color: "#475569", fontWeight: 700 }}>1. HS ĐÃ QUÉT MỞ QR</div>
              <div style={{ fontSize: 22, fontWeight: 900 }}>{teacherReport.funnel4Stages.stage1UniqueScanned}</div>
            </div>
            <div style={{ background: "#eff6ff", border: "1px solid #93c5fd", borderRadius: 10, padding: 10 }}>
              <div style={{ fontSize: 11.5, color: "#1e40af", fontWeight: 700 }}>2. ĐÃ NỘP PHIẾU BÀI</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: "#1e3a8a" }}>{teacherReport.funnel4Stages.stage2Submitted}</div>
            </div>
            <div style={{ background: "#f0f9ff", border: "1px solid #7dd3fc", borderRadius: 10, padding: 10 }}>
              <div style={{ fontSize: 11.5, color: "#0369a1", fontWeight: 700 }}>3. ĐÃ XEM VIDEO GIẢI</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: "#0284c7" }}>{teacherReport.funnel4Stages.stage3WatchedSolutionVideo}</div>
            </div>
            <div style={{ background: "#f0fdf4", border: "1px solid #86efac", borderRadius: 10, padding: 10 }}>
              <div style={{ fontSize: 11.5, color: "#15803d", fontWeight: 700 }}>4. LÀM CÂU ĐỔI SỐ 1–1</div>
              <div style={{ fontSize: 22, fontWeight: 900, color: "#166534" }}>{teacherReport.funnel4Stages.stage4PracticedTwin1To1}</div>
            </div>
          </div>
        </section>
      ) : null}

      {/* KẾT QUẢ CHẤM ĐIỂM NGAY TRÊN WEB (HIỆN LẬP TỨC KHI NỘP XONG Ở CHẾ ĐỘ SUBMIT_TO_REVEAL HOẶC OPEN) */}
      {receipt ? (
        receipt.scoreVisible ? (
          <section style={{ background: "linear-gradient(135deg, #1e3a8a, #1d4ed8)", color: "#fff", borderRadius: 18, padding: "18px 22px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div>
              <div style={{ fontSize: 12, opacity: 0.92, fontWeight: 800 }}>
                🎯 ĐÃ CHẤM ĐIỂM NGAY TRÊN LINK WEB · {receipt.studentName.toUpperCase()} (SBD {receipt.sbd8 || "—"} · MÃ ĐỀ {receipt.examVersion4})
              </div>
              <div style={{ fontSize: 30, fontWeight: 900, marginTop: 2 }}>{receipt.totalScore} / 10 điểm</div>
              <div style={{ fontSize: 13, marginTop: 2, color: "#dbeafe" }}>
                Phần I: <b>{receipt.part1Score}đ</b> · Phần II lũy tiến: <b>{receipt.part2Score}đ</b> · Phần III: <b>{receipt.part3Score}đ</b>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSubmitCard((v) => !v)}
              style={{ padding: "9px 14px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.35)", background: "rgba(255,255,255,0.12)", color: "#fff", fontWeight: 800, fontSize: 12.5, cursor: "pointer" }}
            >
              {showSubmitCard ? "Ẩn khung nộp bài" : "📷 Quét / Nộp lại phiếu khác"}
            </button>
          </section>
        ) : (
          <section style={{ background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: 16, padding: "14px 18px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <div style={{ fontWeight: 900, color: "#166534", fontSize: 15 }}>
                ✓ Đã thu bài nộp của {receipt.studentName} (Mã đề {receipt.examVersion4} · Biên nhận #{receipt.receiptCode})
              </div>
              <div style={{ fontSize: 13, color: "#15803d", marginTop: 4 }}>
                Giáo viên đang bật khóa kín giờ kiểm tra — hệ thống đã chấm ngầm vào sổ điểm và sẽ hiện điểm + đáp án ngay tại đây khi thầy cô mở khóa!
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowSubmitCard((v) => !v)}
              style={{ padding: "8px 13px", borderRadius: 9, border: "1px solid #16a34a", background: "#fff", color: "#166534", fontWeight: 800, fontSize: 12, cursor: "pointer" }}
            >
              {showSubmitCard ? "Thu gọn phiếu" : "Sửa / Nộp lại"}
            </button>
          </section>
        )
      ) : null}

      {/* KHUNG VỪA QUÉT ẢNH PHIẾU GIẤY BỘ GD&ĐT VỪA TÍCH NỘP TRỰC TIẾP TRÊN LINK WEB */}
      {showSubmitCard || !sheet.unlocked ? (
        <section style={{ background: "#ffffff", border: isInstantGradeOnSubmit ? "2px solid #0284c7" : "2px solid #f59e0b", borderRadius: 18, padding: "20px 22px", display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ background: isInstantGradeOnSubmit ? "#f0f9ff" : "#fffbeb", border: isInstantGradeOnSubmit ? "1px solid #7dd3fc" : "1px solid #fcd34d", borderRadius: 12, padding: "12px 16px" }}>
            <div style={{ fontSize: 12.5, fontWeight: 900, color: isInstantGradeOnSubmit ? "#0369a1" : "#b45309" }}>
              {isInstantGradeOnSubmit
                ? "⚡ CHẾ ĐỘ QUÉT & NỘP BÀI TRÊN LINK WEB — NỘP XONG CHẤM ĐIỂM & XEM ĐÁP ÁN LUÔN"
                : "🔒 CHỐT CHẶN CHỐNG LỘ ĐÁP ÁN 3 TẦNG TRÊN SERVER"}
            </div>
            <div style={{ fontSize: 14.5, fontWeight: 800, color: isInstantGradeOnSubmit ? "#0c4a6e" : "#78350f", marginTop: 4 }}>
              {isInstantGradeOnSubmit
                ? "Em có thể chụp/tải ảnh phiếu tô giấy chuẩn Bộ GD&ĐT để tự điền đáp án hoặc tích trực tiếp bên dưới — bấm Nộp là biết điểm và xem lời giải ngay!"
                : sheet.lockMode === "LOCKED"
                  ? "Đáp án đang khóa kín trong giờ làm bài — Em chụp ảnh phiếu tô hoặc tích chọn bên dưới để nộp bài cho thầy cô"
                  : `Đáp án & Video giải 1080p sẽ mở sau ${mins} phút ${String(secs).padStart(2, "0")} giây`}
            </div>
          </div>

          {/* THANH QUÉT ẢNH PHIẾU TRẮC NGHIỆM GIẤY BỘ GD&ĐT + ĐÍNH KÈM ẢNH MẶT 2 TỰ LUẬN NGAY TRÊN WEB */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, padding: "12px 14px", borderRadius: 12, background: "#f8fafc", border: "1.5px dashed #0284c7", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ flex: "1 1 280px" }}>
              <div style={{ fontSize: 13.5, fontWeight: 900, color: "#0f172a" }}>
                📷 Quét ảnh Phiếu Tô Giấy Chuẩn Bộ GD&amp;ĐT ngay trên trình duyệt Web
              </div>
              <div style={{ fontSize: 12, color: "#475569", marginTop: 2 }}>
                {omrPreviewName
                  ? `Đã nạp ảnh phiếu: ${omrPreviewName}${essayImageName ? ` · Kèm ảnh Tự luận: ${essayImageName}` : ""}`
                  : "Không cần cài App — chụp thẳng tờ phiếu Bộ GD&ĐT đã tô chì để tự điền SBD, Mã đề và các câu trắc nghiệm."}
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <label style={{ padding: "9px 14px", borderRadius: 10, background: "#0284c7", color: "#fff", fontWeight: 800, fontSize: 12.5, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
                {scanningOmr ? "⏳ Đang đọc ô tô..." : "📷 Chụp / Tải Ảnh Mặt 1 Trắc Nghiệm"}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  style={{ display: "none" }}
                  onChange={(e) => handleScanOmrPhotoOnWeb(e.target.files?.[0])}
                />
              </label>
              <label style={{ padding: "9px 13px", borderRadius: 10, background: "#fff", border: "1px solid #64748b", color: "#1e293b", fontWeight: 800, fontSize: 12.5, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
                📎 Đính kèm Mặt 2 Tự luận
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setEssayImageName(f.name);
                      toast.success(`Đã đính kèm ảnh bài làm Tự luận: ${f.name}`);
                    }
                  }}
                />
              </label>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
            <input
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="4. Họ và tên thí sinh (*)"
              style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: 13.5 }}
            />
            <input
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="3. Phòng thi / Lớp (VD: 12A1)"
              style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: 13.5 }}
            />
            <input
              value={sbd8}
              onChange={(e) => setSbd8(e.target.value)}
              placeholder="7. Số báo danh (8 số)"
              maxLength={8}
              style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: 13.5 }}
            />
            <input
              value={examVersion4}
              onChange={(e) => setExamVersion4(e.target.value)}
              placeholder="8. Mã đề thi (4 số)"
              maxLength={4}
              style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: 13.5 }}
            />
          </div>

          <div style={{ display: "grid", gap: 8 }}>
            {(sheet.items || []).map((it: any) => {
              const part = it.part || "I";
              const qKey = String(it.index);
              const curP2 = (part2Ans[qKey] || "____").padEnd(4, "_");
              return (
                <div key={it.index} style={{ border: "1px solid #cbd5e1", background: "#f8fafc", borderRadius: 11, padding: "10px 14px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div style={{ flex: "1 1 280px" }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#0f172a" }}>Phần {part} · Câu {it.index} ({it.lesson})</div>
                    <div style={{ fontSize: 13, color: "#334155", marginTop: 2 }}>{it.promptPreview}</div>
                  </div>
                  {part === "I" ? (
                    <div style={{ display: "flex", gap: 6 }}>
                      {["A", "B", "C", "D"].map((opt) => {
                        const active = part1Ans[qKey] === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setPart1Ans((p) => ({ ...p, [qKey]: opt }))}
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: "50%",
                              border: active ? "2px solid #0f172a" : "1.5px solid #475569",
                              background: active ? "#0f172a" : "#fff",
                              color: active ? "#fff" : "#0f172a",
                              fontWeight: 800,
                              cursor: "pointer",
                            }}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  ) : part === "II" ? (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {["a", "b", "c", "d"].map((subLbl, sIdx) => {
                        const ch = curP2[sIdx];
                        return (
                          <div key={subLbl} style={{ display: "inline-flex", alignItems: "center", gap: 3, background: "#fff", border: "1px solid #cbd5e1", borderRadius: 8, padding: "3px 6px" }}>
                            <span style={{ fontSize: 11.5, fontWeight: 800 }}>{subLbl})</span>
                            {(["Đ", "S"] as const).map((ds) => {
                              const on = ch === ds;
                              return (
                                <button
                                  key={ds}
                                  type="button"
                                  onClick={() => togglePart2Sub(qKey, sIdx, ds)}
                                  style={{
                                    width: 24,
                                    height: 24,
                                    borderRadius: "50%",
                                    border: on ? "1.5px solid #0f172a" : "1px solid #94a3b8",
                                    background: on ? "#0f172a" : "#fff",
                                    color: on ? "#fff" : "#334155",
                                    fontSize: 11,
                                    fontWeight: 800,
                                    cursor: "pointer",
                                  }}
                                >
                                  {ds}
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  ) : part === "III" ? (
                    <input
                      value={part3Ans[qKey] || ""}
                      onChange={(e) => setPart3Ans((p) => ({ ...p, [qKey]: e.target.value }))}
                      placeholder="Đáp số (VD: -1,5)"
                      maxLength={4}
                      style={{ width: 150, padding: "7px 10px", borderRadius: 8, border: "1.5px solid #334155", fontSize: 13, fontWeight: 700 }}
                    />
                  ) : (
                    <span style={{ fontSize: 12, color: "#475569", fontWeight: 700 }}>Trình bày ở Mặt 2 Tự luận</span>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmitAnswers}
            style={{ padding: "13px 18px", borderRadius: 12, border: "none", background: isInstantGradeOnSubmit ? "#0284c7" : "#be123c", color: "#fff", fontSize: 14.5, fontWeight: 900, cursor: "pointer" }}
          >
            {submitting
              ? "Đang chấm bài..."
              : isInstantGradeOnSubmit
                ? "📤 Nộp Bài Trên Web — Chấm Điểm & Mở Xem Đáp Án Ngay"
                : "📤 Nộp Phiếu Trả Lời Chuẩn Bộ GD&ĐT Cho Giáo Viên"}
          </button>
        </section>
      ) : null}

      {/* BẢNG ĐÁP ÁN CHI TIẾT & VIDEO 1080P (HIỆN NGAY SAU KHI NỘP Ở CHẾ ĐỘ SUBMIT_TO_REVEAL HOẶC KHI ĐÃ MỞ KHÓA) */}
      {sheet.unlocked ? (
        <section style={{ background: "#ffffff", border: "1.5px solid #86efac", borderRadius: 18, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 17.5, fontWeight: 900, color: "#0f172a" }}>
              ✅ Đáp Án Chuẩn Từng Câu &amp; Video 1080p Chữa Chi Tiết
            </h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {!showSubmitCard ? (
                <button
                  type="button"
                  onClick={() => setShowSubmitCard(true)}
                  style={{ padding: "8px 13px", borderRadius: 10, border: "1px solid #0284c7", background: "#f0f9ff", color: "#0369a1", fontWeight: 850, fontSize: 12, cursor: "pointer" }}
                >
                  📷 Quét / Nộp thử bài trên Web để tự chấm điểm
                </button>
              ) : null}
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
          </div>
          <div style={{ display: "grid", gap: 10 }}>
            {(sheet.items || []).map((it: any) => {
              const stuAnsObj = receipt?.studentAnswers;
              const qKey = String(it.index);
              const picked =
                it.part === "II"
                  ? stuAnsObj?.part2?.[qKey]
                  : it.part === "III"
                    ? stuAnsObj?.part3?.[qKey]
                    : stuAnsObj?.part1?.[qKey];
              const isWrong = Array.isArray(receipt?.wrongRootIndices) && receipt.wrongRootIndices.includes(it.index);
              return (
                <div
                  key={it.index}
                  style={{
                    border: picked ? (isWrong ? "1.5px solid #fca5a5" : "1.5px solid #86efac") : "1px solid #e2e8f0",
                    background: picked ? (isWrong ? "#fff1f2" : "#f0fdf4") : "#fff",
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
                    <div style={{ fontSize: 12.5, fontWeight: 850, color: "#047857", display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                      <span>Phần {it.part || "I"} · Câu {it.index} · {it.lesson}</span>
                      <span style={{ background: "#dcfce7", color: "#166534", padding: "2px 8px", borderRadius: 6 }}>
                        Đáp án chuẩn: {it.answerText}
                      </span>
                      {picked ? (
                        <span style={{ background: isWrong ? "#fee2e2" : "#dbeafe", color: isWrong ? "#991b1b" : "#1e40af", padding: "2px 8px", borderRadius: 6 }}>
                          Em đã nộp: {String(picked)} {isWrong ? "✗ Cần xem Video chữa" : "✓ Đúng"}
                        </span>
                      ) : null}
                    </div>
                    <div style={{ fontSize: 13.5, color: "#1e293b", marginTop: 4 }}>{it.promptPreview}</div>
                  </div>
                  {it.seoPath ? (
                    <button
                      type="button"
                      onClick={() => {
                        const devId = getOrCreateDeviceSessionV54();
                        fetchJsonV53(`/api/v54/exam-qr/${encodeURIComponent(code)}/telemetry`, {
                          method: "POST",
                          body: JSON.stringify({ deviceSessionId: devId, action: "watched_video", questionIndex: it.index }),
                        }).catch(() => {});
                        onNavigate(it.seoPath);
                      }}
                      style={{ padding: "8px 13px", borderRadius: 10, border: "none", background: "#059669", color: "#fff", fontWeight: 850, fontSize: 12.5, cursor: "pointer" }}
                    >
                      🎬 Xem Video 1080p Miễn Phí &amp; Câu Đổi Số →
                    </button>
                  ) : !nativeSafe ? (
                    <button
                      type="button"
                      onClick={() => onNavigate("/?tripwire=1")}
                      style={{ padding: "8px 13px", borderRadius: 10, border: "1px solid #f59e0b", background: "#fffbeb", color: "#92400e", fontWeight: 850, fontSize: 12, cursor: "pointer" }}
                    >
                      🔓 Mở Video câu này với Vé 39.000đ
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <section style={{ background: "#fffbeb", border: "1.5px solid #fcd34d", borderRadius: 16, padding: "14px 18px", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div style={{ flex: "1 1 340px" }}>
          <div style={{ fontSize: 14, fontWeight: 900, color: "#92400e" }}>
            🎒 Muốn xem lại đề này &amp; Video câu sai sau khi tắt máy mà khỏi lo mất tờ giấy?
          </div>
          <div style={{ fontSize: 12.5, color: "#78350f", marginTop: 2 }}>
            Đề đã tự ghim tạm 30 ngày trên máy. Nhập SĐT hoặc Email để lưu vĩnh viễn vào <b>Balo Đề Trên Lớp</b> &amp; nhận ngay +2 lượt xem Video 1080p!
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            value={accountLinkInput}
            onChange={(e) => setAccountLinkInput(e.target.value)}
            placeholder="Nhập SĐT hoặc Email của em"
            style={{ padding: "9px 12px", borderRadius: 9, border: "1px solid #f59e0b", fontSize: 13 }}
          />
          <button
            type="button"
            onClick={handleSavePermanentBackpack}
            style={{ padding: "9px 14px", borderRadius: 9, border: "none", background: "#d97706", color: "#fff", fontWeight: 800, fontSize: 13, cursor: "pointer" }}
          >
            Ghim Vĩnh Viễn Vào Balo
          </button>
        </div>
      </section>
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
