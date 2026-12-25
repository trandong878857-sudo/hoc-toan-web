// Hợp đồng Thi công Kỹ thuật Toàn diện v9.9 — Đại số Quyền Chồng nhau, 17 Khóa học/Combo, Múi giờ +07:00, Bảo lưu >=7d & Hoàn tiền
export const VN_OFFSET_MS = 7 * 3600 * 1000;
export const DAY_MS = 86_400_000;
export const MIN_PAUSE_DEDUCTION_MS = 7 * DAY_MS; // 604_800_000 ms (chống đóng/mở hàng đêm)

// Ba mốc neo mùa thi 2027 chính xác tới từng mili-giây ở Asia/Ho_Chi_Minh (23:59:59.999+07:00)
export const ANCHOR_2027_06_30_VN_MS = 1814374799999; // Date.parse("2027-06-30T23:59:59.999+07:00")
export const ANCHOR_2027_07_15_VN_MS = 1815670799999; // Date.parse("2027-07-15T23:59:59.999+07:00")
export const ANCHOR_2027_07_31_VN_MS = 1817053199999; // Date.parse("2027-07-31T23:59:59.999+07:00")

export type AiQuotaTierV99 = "free" | "exam_only" | "exam_pro" | "self_paced_plus";

export interface DailyTierCapsV99 {
  readonly selfExams: number;
  readonly explanations: number;
  readonly aiTurns: number;
  readonly quickAsk: number;
  readonly deepTutorQuestions: number;
  readonly essayAiGrades: number;
  readonly casioTrials: number;
}

export const TIER_DAILY_CAPS_V99: Record<AiQuotaTierV99, DailyTierCapsV99> = {
  free: {
    selfExams: 1,
    explanations: 3,
    aiTurns: 3,
    quickAsk: 3,
    deepTutorQuestions: 1,
    essayAiGrades: 0,
    casioTrials: 1,
  },
  exam_only: {
    selfExams: 9999,
    explanations: 9999,
    aiTurns: 3,
    quickAsk: 3,
    deepTutorQuestions: 1,
    essayAiGrades: 0,
    casioTrials: 1,
  },
  exam_pro: {
    selfExams: 9999,
    explanations: 9999,
    aiTurns: 20,
    quickAsk: 15,
    deepTutorQuestions: 10,
    essayAiGrades: 5,
    casioTrials: 9999,
  },
  self_paced_plus: {
    selfExams: 9999,
    explanations: 9999,
    aiTurns: 40,
    quickAsk: 30,
    deepTutorQuestions: 25,
    essayAiGrades: 10,
    casioTrials: 9999,
  },
};

export interface CommercialProductSpecV99 {
  readonly index: number;
  readonly productCode: string;
  readonly title: string;
  readonly retailPriceVnd: number;
  readonly duoPriceVnd: number | null;
  readonly rollingDays: number;
  readonly seasonAnchorMs: number | null;
  readonly maxPauses: number;
  readonly maxFreezeDays: number;
  readonly aiTier: AiQuotaTierV99;
  readonly decomposedScopes: readonly string[];
  readonly bonusPlusDays?: number;
}

export const COMMERCIAL_CATALOG_17_V99: Record<string, CommercialProductSpecV99> = {
  tripwire_pack: {
    index: 1,
    productCode: "tripwire_pack",
    title: "Vé Học & Thi Thử 7 Ngày",
    retailPriceVnd: 39_000,
    duoPriceVnd: null,
    rollingDays: 7,
    seasonAnchorMs: null,
    maxPauses: 0,
    maxFreezeDays: 0,
    aiTier: "exam_pro",
    decomposedScopes: ["tripwire_pack"],
  },
  tn_7plus: {
    index: 2,
    productCode: "tn_7plus",
    title: "Kho Đề Thi Thử TN THPT Trường & Sở 2026–2027",
    retailPriceVnd: 199_000,
    duoPriceVnd: 338_000,
    rollingDays: 210,
    seasonAnchorMs: ANCHOR_2027_07_15_VN_MS,
    maxPauses: 1,
    maxFreezeDays: 45,
    aiTier: "exam_pro",
    decomposedScopes: ["tn_7plus"],
  },
  vact_20: {
    index: 3,
    productCode: "vact_20",
    title: "Trọn Bộ 20 Đề ĐGNL ĐHQG TP.HCM (V-ACT 2027)",
    retailPriceVnd: 299_000,
    duoPriceVnd: 518_000,
    rollingDays: 180,
    seasonAnchorMs: ANCHOR_2027_06_30_VN_MS,
    maxPauses: 1,
    maxFreezeDays: 45,
    aiTier: "exam_pro",
    decomposedScopes: ["vact_20"],
  },
  hsca_10_10: {
    index: 4,
    productCode: "hsca_10_10",
    title: "Bộ 20 Đề Toán Chuyên Biệt ĐHSP (H-SCA 2027)",
    retailPriceVnd: 249_000,
    duoPriceVnd: 418_000,
    rollingDays: 180,
    seasonAnchorMs: ANCHOR_2027_06_30_VN_MS,
    maxPauses: 1,
    maxFreezeDays: 45,
    aiTier: "exam_pro",
    decomposedScopes: ["hsca_10_10"],
  },
  sat_math_20: {
    index: 5,
    productCode: "sat_math_20",
    title: "Bộ 20 Đề Digital SAT Math Thực Chiến (10+10 Bluebook)",
    retailPriceVnd: 399_000,
    duoPriceVnd: 698_000,
    rollingDays: 240,
    seasonAnchorMs: null, // SAT thi quanh năm -> Rolling 240 ngày thuần
    maxPauses: 2,
    maxFreezeDays: 60,
    aiTier: "exam_pro",
    decomposedScopes: ["sat_math_20"],
  },
  sgk_10_step4: {
    index: 6,
    productCode: "sgk_10_step4",
    title: "Khóa Toán 10 KNTT — Phòng Học 4 Bước Cả Năm",
    retailPriceVnd: 249_000,
    duoPriceVnd: null,
    rollingDays: 300,
    seasonAnchorMs: ANCHOR_2027_07_31_VN_MS,
    maxPauses: 2,
    maxFreezeDays: 90,
    aiTier: "self_paced_plus",
    decomposedScopes: ["sgk_10_step4"],
  },
  sgk_11_step4: {
    index: 7,
    productCode: "sgk_11_step4",
    title: "Khóa Toán 11 KNTT — Phòng Học 4 Bước Cả Năm",
    retailPriceVnd: 249_000,
    duoPriceVnd: null,
    rollingDays: 300,
    seasonAnchorMs: ANCHOR_2027_07_31_VN_MS,
    maxPauses: 2,
    maxFreezeDays: 90,
    aiTier: "self_paced_plus",
    decomposedScopes: ["sgk_11_step4"],
  },
  sgk_12_step4: {
    index: 8,
    productCode: "sgk_12_step4",
    title: "Khóa Toán 12 KNTT — Phòng Học 4 Bước Cả Năm",
    retailPriceVnd: 249_000,
    duoPriceVnd: null,
    rollingDays: 300,
    seasonAnchorMs: ANCHOR_2027_07_31_VN_MS,
    maxPauses: 2,
    maxFreezeDays: 90,
    aiTier: "self_paced_plus",
    decomposedScopes: ["sgk_12_step4"],
  },
  bundle_tn_vact: {
    index: 9,
    productCode: "bundle_tn_vact",
    title: "Combo Tốt Nghiệp + V-ACT",
    retailPriceVnd: 399_000,
    duoPriceVnd: null,
    rollingDays: 210,
    seasonAnchorMs: ANCHOR_2027_07_15_VN_MS,
    maxPauses: 1,
    maxFreezeDays: 45,
    aiTier: "self_paced_plus",
    decomposedScopes: ["tn_7plus", "vact_20"],
  },
  bundle_south_dgnl: {
    index: 10,
    productCode: "bundle_south_dgnl",
    title: "Combo Kép ĐGNL Phía Nam (V-ACT + H-SCA + 180d Plus)",
    retailPriceVnd: 449_000,
    duoPriceVnd: null,
    rollingDays: 180,
    seasonAnchorMs: ANCHOR_2027_06_30_VN_MS,
    maxPauses: 1,
    maxFreezeDays: 45,
    aiTier: "self_paced_plus",
    decomposedScopes: ["vact_20", "hsca_10_10", "plus_utility"],
    bonusPlusDays: 180, // Đã nâng từ 120d cũ lên 180d khớp hạn đề
  },
  bundle_finish_2k9: {
    index: 11,
    productCode: "bundle_finish_2k9",
    title: "Combo Về Đích 2K9 (Toán 12 + Trường & Sở)",
    retailPriceVnd: 499_000,
    duoPriceVnd: null,
    rollingDays: 300,
    seasonAnchorMs: ANCHOR_2027_07_31_VN_MS,
    maxPauses: 2,
    maxFreezeDays: 90,
    aiTier: "self_paced_plus",
    decomposedScopes: ["sgk_12_step4", "tn_7plus"],
  },
  bundle_vip_2k9: {
    index: 12,
    productCode: "bundle_vip_2k9",
    title: "Combo Toàn Diện VIP 2K9 (Toán 12 + TN + V-ACT + 365d Plus)",
    retailPriceVnd: 649_000,
    duoPriceVnd: null,
    rollingDays: 365,
    seasonAnchorMs: ANCHOR_2027_07_31_VN_MS,
    maxPauses: 2,
    maxFreezeDays: 90,
    aiTier: "self_paced_plus",
    decomposedScopes: ["sgk_12_step4", "tn_7plus", "vact_20", "plus_utility"],
    bonusPlusDays: 365,
  },
  plus14: {
    index: 13,
    productCode: "plus14",
    title: "Gói Tiện Ích Học Sinh Plus 14 Ngày",
    retailPriceVnd: 39_000,
    duoPriceVnd: null,
    rollingDays: 14,
    seasonAnchorMs: null,
    maxPauses: 0,
    maxFreezeDays: 0,
    aiTier: "exam_pro",
    decomposedScopes: ["plus_utility"],
  },
  plus150: {
    index: 14,
    productCode: "plus150",
    title: "Gói Tiện Ích Học Sinh Plus 150 Ngày",
    retailPriceVnd: 119_000,
    duoPriceVnd: null,
    rollingDays: 150,
    seasonAnchorMs: null,
    maxPauses: 1,
    maxFreezeDays: 30,
    aiTier: "self_paced_plus",
    decomposedScopes: ["plus_utility"],
  },
  plus300: {
    index: 15,
    productCode: "plus300",
    title: "Gói Tiện Ích Học Sinh Plus 300 Ngày",
    retailPriceVnd: 199_000,
    duoPriceVnd: null,
    rollingDays: 300,
    seasonAnchorMs: null,
    maxPauses: 2,
    maxFreezeDays: 90,
    aiTier: "self_paced_plus",
    decomposedScopes: ["plus_utility"],
  },
  teacher_offline_class: {
    index: 16,
    productCode: "teacher_offline_class",
    title: "Quyền Lớp Học Thêm Giáo Viên (Chu kỳ 30/90/150d)",
    retailPriceVnd: 0,
    duoPriceVnd: null,
    rollingDays: 90,
    seasonAnchorMs: null,
    maxPauses: 1,
    maxFreezeDays: 30,
    aiTier: "free", // Không rò Plus toàn sàn!
    decomposedScopes: ["class_grant"],
  },
  financial_aid: {
    index: 17,
    productCode: "financial_aid",
    title: "Học Bổng Hỗ Trợ Học Sinh Hoàn Cảnh Khó Khăn",
    retailPriceVnd: 0,
    duoPriceVnd: null,
    rollingDays: 150,
    seasonAnchorMs: ANCHOR_2027_07_15_VN_MS,
    maxPauses: 2,
    maxFreezeDays: 90,
    aiTier: "self_paced_plus",
    decomposedScopes: ["financial_aid_plus"],
  },
};

/** Chuyển mốc Unix ms (UTC) sang chuỗi ngày chuẩn Việt Nam `YYYY-MM-DD` (reset đúng 00:00:00.000+07:00). */
export function toDateVn(nowMs: number): string {
  const shifted = new Date(nowMs + VN_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Tính thời hạn `expires_at_ms` cho 17 sản phẩm thương mại (kèm nối đuôi `queue` khi mua trùng cùng nguồn). */
export function computeProductExpiresAtMs(
  productCode: string,
  paidAtMs: number,
  existingSameSourceExpiresAtMs: number = 0,
  customCycleDays?: number,
): number {
  const spec = COMMERCIAL_CATALOG_17_V99[productCode];
  if (!spec) throw new Error(`Không tìm thấy mã sản phẩm thương mại: ${productCode}`);
  const days = customCycleDays ?? spec.rollingDays;
  const baseMs = existingSameSourceExpiresAtMs > paidAtMs ? existingSameSourceExpiresAtMs : paidAtMs;
  const rollingEndMs = baseMs + days * DAY_MS;
  if (spec.seasonAnchorMs !== null && existingSameSourceExpiresAtMs <= paidAtMs) {
    return Math.max(rollingEndMs, spec.seasonAnchorMs);
  }
  return rollingEndMs;
}

/** Nâng cấp SGK Cơ bản (249k) -> Full SBT (+150k <=14d / +179k >14d), đảm bảo còn tối thiểu 120 ngày học. */
export function computeSbtUpgradeOffer(
  baseEnrolledAtMs: number,
  baseExpiresAtMs: number,
  nowMs: number,
): { upgradeFeeVnd: number; newExpiresAtMs: number } {
  const within14Days = nowMs - baseEnrolledAtMs <= 14 * DAY_MS;
  return {
    upgradeFeeVnd: within14Days ? 150_000 : 179_000,
    newExpiresAtMs: Math.max(baseExpiresAtMs, nowMs + 120 * DAY_MS),
  };
}

export interface EntitlementRecordV99 {
  readonly id: number;
  readonly studentId: number;
  readonly scopeId: string;
  readonly sourceKind: "sepay_order" | "bundle_order" | "teacher_grant" | "financial_aid";
  readonly sourceRefId: string;
  readonly bundleOrderId: string | null;
  readonly aiTier: AiQuotaTierV99;
  readonly status: "active" | "on_leave" | "expired" | "revoked";
  readonly startsAtMs: number;
  readonly expiresAtMs: number;
  readonly paidAmountVnd: number;
  readonly pauseCount: number;
  readonly maxPauses: number;
  readonly freezeUsedMs: number;
  readonly maxFreezeMs: number;
  readonly pausedAtMs: number | null;
  readonly frozenRemainingMs: number | null;
  readonly autoResumeAtMs: number | null;
  readonly hideSensitiveLabel: boolean;
}

export interface EvaluatedStudentEntitlementsV99 {
  readonly openScopes: ReadonlySet<string>;
  readonly effectiveAiTier: AiQuotaTierV99;
  readonly dailyCaps: DailyTierCapsV99;
  readonly isBlockedBySafety: boolean;
  readonly visibleBadgesForTeacher: readonly string[];
}

function aiTierRankV99(tier: AiQuotaTierV99): number {
  switch (tier) {
    case "free":
      return 0;
    case "exam_only":
      return 1;
    case "exam_pro":
      return 2;
    case "self_paced_plus":
      return 3;
  }
}

/**
 * ĐIỀU 1 ĐÃ KHÓA CỨNG:
 * - Mở nội dung = UNION của mọi dòng `active` và `expiresAtMs > nowMs`
 * - Hạn mức AI = MAX của mọi dòng `active` (TUYỆT ĐỐI KHÔNG CỘNG DỒN!)
 * - An toàn = STRICT-DENY (`suspended` / `pending_deletion` chặn toàn bộ)
 * - Nhãn `financial_aid` (S6) ẩn tuyệt đối khỏi giao diện giáo viên
 */
export function evaluateStudentEntitlementAlgebra(
  rows: readonly EntitlementRecordV99[],
  studentStatus: "active" | "suspended" | "pending_deletion" | "shredded",
  nowMs: number,
): EvaluatedStudentEntitlementsV99 {
  if (studentStatus !== "active") {
    return {
      openScopes: new Set(),
      effectiveAiTier: "free",
      dailyCaps: {
        selfExams: 0,
        explanations: 0,
        aiTurns: 0,
        quickAsk: 0,
        deepTutorQuestions: 0,
        essayAiGrades: 0,
        casioTrials: 0,
      },
      isBlockedBySafety: true,
      visibleBadgesForTeacher: [],
    };
  }

  const openScopes = new Set<string>();
  let highestTier: AiQuotaTierV99 = "free";
  const teacherBadges: string[] = [];

  for (const row of rows) {
    const effectivelyActive =
      row.status === "active" && row.expiresAtMs > nowMs;
    if (!effectivelyActive) continue;
    openScopes.add(row.scopeId);
    if (aiTierRankV99(row.aiTier) > aiTierRankV99(highestTier)) {
      highestTier = row.aiTier;
    }
    if (!row.hideSensitiveLabel && row.sourceKind !== "financial_aid") {
      teacherBadges.push(row.scopeId);
    }
  }

  return {
    openScopes,
    effectiveAiTier: highestTier,
    dailyCaps: TIER_DAILY_CAPS_V99[highestTier],
    isBlockedBySafety: false,
    visibleBadgesForTeacher: teacherBadges,
  };
}

/** Tính hạn mức còn lại trong ngày (UTC+07:00) khi nâng/hạ gói giữa ngày: không bao giờ âm, không cộng dồn. */
export function computeRemainingDailyQuotaVn(
  currentMaxCap: number,
  usedTodayOnSameDateVn: number,
): number {
  return Math.max(0, currentMaxCap - Math.max(0, usedTodayOnSameDateVn));
}

/** Kiểm tra Mid-Attempt Grace (S9): gói hết hạn giữa lúc đang thi vẫn được lưu bài & nộp nốt trước `attemptDeadlineMs`. */
export function canAccessContentOrFinishMidAttempt(opts: {
  algebra: EvaluatedStudentEntitlementsV99;
  requiredScopeId: string;
  inProgressAttempt?: { status: string; deadlineAtMs: number; actionKind: "save_or_submit" | "start_new" };
  nowMs: number;
}): boolean {
  if (opts.algebra.isBlockedBySafety) return false;
  if (
    opts.inProgressAttempt &&
    opts.inProgressAttempt.status === "in_progress" &&
    opts.inProgressAttempt.actionKind === "save_or_submit" &&
    opts.nowMs <= opts.inProgressAttempt.deadlineAtMs
  ) {
    return true;
  }
  return opts.algebra.openScopes.has(opts.requiredScopeId);
}

/** Đóng băng gói (on_leave): kỳ hạn gốc >= 90d, hạn còn lại >= 7d, còn lượt pause. */
export function pauseEntitlementRow(
  row: EntitlementRecordV99,
  initialDurationDays: number,
  nowMs: number,
): EntitlementRecordV99 {
  if (initialDurationDays < 90 || row.maxPauses <= 0) {
    throw new Error("PAUSE_NOT_ELIGIBLE: Gói dưới 90 ngày không hỗ trợ bảo lưu.");
  }
  if (row.status !== "active") {
    throw new Error("PAUSE_INVALID_STATE: Chỉ đóng băng được gói đang active.");
  }
  const remainingMs = row.expiresAtMs - nowMs;
  if (remainingMs < MIN_PAUSE_DEDUCTION_MS) {
    throw new Error("PAUSE_TOO_LITTLE_REMAINING: Thời hạn còn lại dưới 7 ngày không thể bảo lưu.");
  }
  if (row.pauseCount >= row.maxPauses) {
    throw new Error("PAUSE_COUNT_EXCEEDED: Đã hết số lần bảo lưu tối đa của gói.");
  }
  const freezeAllowanceLeftMs = row.maxFreezeMs - row.freezeUsedMs;
  if (freezeAllowanceLeftMs < MIN_PAUSE_DEDUCTION_MS) {
    throw new Error("PAUSE_ALLOWANCE_EXHAUSTED: Quỹ ngày bảo lưu còn lại dưới 7 ngày.");
  }
  return {
    ...row,
    status: "on_leave",
    pauseCount: row.pauseCount + 1,
    pausedAtMs: nowMs,
    frozenRemainingMs: remainingMs,
    autoResumeAtMs: nowMs + freezeAllowanceLeftMs,
  };
}

/** Mở lại gói đang bảo lưu: mở sớm trước 7 ngày vẫn khấu trừ tròn 7 ngày vào quỹ trần bảo lưu! */
export function resumeEntitlementRow(row: EntitlementRecordV99, nowMs: number): EntitlementRecordV99 {
  if (row.status !== "on_leave" || row.pausedAtMs === null || row.frozenRemainingMs === null) {
    throw new Error("RESUME_INVALID_STATE: Gói không ở trạng thái đang bảo lưu.");
  }
  const effectiveResumeMs =
    row.autoResumeAtMs !== null ? Math.min(nowMs, row.autoResumeAtMs) : nowMs;
  const actualElapsedMs = Math.max(0, effectiveResumeMs - row.pausedAtMs);
  const billedFreezeMs = Math.min(
    row.maxFreezeMs - row.freezeUsedMs,
    Math.max(MIN_PAUSE_DEDUCTION_MS, actualElapsedMs),
  );
  return {
    ...row,
    status: "active",
    expiresAtMs: effectiveResumeMs + row.frozenRemainingMs,
    freezeUsedMs: row.freezeUsedMs + billedFreezeMs,
    pausedAtMs: null,
    frozenRemainingMs: null,
    autoResumeAtMs: null,
  };
}

export interface UsageConsumptionSummary {
  readonly gradedExamsSubmitted: number;
  readonly paidVideosWatchedOver30Pct: number;
  readonly fullPdfBundlesDownloaded: number;
}

export function isWithinTrialRefundThreshold(u: UsageConsumptionSummary): boolean {
  return (
    u.gradedExamsSubmitted <= 1 &&
    u.paidVideosWatchedOver30Pct <= 3 &&
    u.fullPdfBundlesDownloaded === 0
  );
}

export interface RefundAndClawbackDecision {
  readonly eligible: boolean;
  readonly refundKind: "full_7d" | "partial_combo_14d" | "prorata_tech_fault" | "denied";
  readonly refundAmountVnd: number;
  readonly revokedScopes: readonly string[];
  readonly keptScopes: readonly string[];
  readonly clawbackTripwireCreditVnd: number;
  readonly clawbackAffiliateCommissionVnd: number;
  readonly clawbackTeacherShuffleCredits: number;
}

/**
 * Tính hoàn tiền đơn lẻ (<=7d ngưỡng thử), hoàn 1 phần Combo (<=14d trừ giá bán lẻ khóa giữ lại/vượt ngưỡng),
 * hoàn Pro-rata lỗi kỹ thuật, kèm bút toán Clawback tự động ví 39k / hoa hồng đại sứ / lượt trộn thưởng GV.
 */
export function computeRefundAndClawbackV99(opts: {
  productCode: string;
  actualCashPaidVnd: number;
  paidAtMs: number;
  nowMs: number;
  isPlatformTechFault?: boolean;
  initialDurationMs?: number;
  perScopeUsage: Record<string, UsageConsumptionSummary>;
  requestedCancelScopes: readonly string[];
  grantedTripwireCreditVnd?: number;
  grantedAffiliateCommissionVnd?: number;
  grantedTeacherShuffleCredits?: number;
}): RefundAndClawbackDecision {
  const spec = COMMERCIAL_CATALOG_17_V99[opts.productCode];
  if (!spec) throw new Error(`Unknown productCode: ${opts.productCode}`);
  const ageMs = Math.max(0, opts.nowMs - opts.paidAtMs);

  if (opts.isPlatformTechFault) {
    const totalMs = Math.max(DAY_MS, opts.initialDurationMs ?? spec.rollingDays * DAY_MS);
    const remainingMs = Math.max(0, totalMs - ageMs);
    const refundAmount = Math.floor((opts.actualCashPaidVnd * remainingMs) / totalMs);
    return {
      eligible: refundAmount > 0,
      refundKind: "prorata_tech_fault",
      refundAmountVnd: refundAmount,
      revokedScopes: [...spec.decomposedScopes],
      keptScopes: [],
      clawbackTripwireCreditVnd: opts.grantedTripwireCreditVnd ?? 0,
      clawbackAffiliateCommissionVnd: opts.grantedAffiliateCommissionVnd ?? 0,
      clawbackTeacherShuffleCredits: opts.grantedTeacherShuffleCredits ?? 0,
    };
  }

  const allScopes = spec.decomposedScopes;
  const isCombo = allScopes.length > 1;
  const cancellingAll = allScopes.every((s) => opts.requestedCancelScopes.includes(s));

  if (cancellingAll && ageMs <= 7 * DAY_MS) {
    const allWithinTrial = allScopes.every((sc) =>
      isWithinTrialRefundThreshold(
        opts.perScopeUsage[sc] ?? { gradedExamsSubmitted: 0, paidVideosWatchedOver30Pct: 0, fullPdfBundlesDownloaded: 0 },
      ),
    );
    if (allWithinTrial) {
      return {
        eligible: true,
        refundKind: "full_7d",
        refundAmountVnd: opts.actualCashPaidVnd,
        revokedScopes: [...allScopes],
        keptScopes: [],
        clawbackTripwireCreditVnd: opts.grantedTripwireCreditVnd ?? 0,
        clawbackAffiliateCommissionVnd: opts.grantedAffiliateCommissionVnd ?? 0,
        clawbackTeacherShuffleCredits: opts.grantedTeacherShuffleCredits ?? 0,
      };
    }
  }

  if (isCombo && ageMs <= 14 * DAY_MS) {
    const keptScopes: string[] = [];
    const revokedScopes: string[] = [];
    let retailSumKeptVnd = 0;

    for (const sc of allScopes) {
      if (sc === "plus_utility") continue; // Quyền Plus tặng kèm tự thu hồi khi hủy khóa
      const usage = opts.perScopeUsage[sc] ?? {
        gradedExamsSubmitted: 0,
        paidVideosWatchedOver30Pct: 0,
        fullPdfBundlesDownloaded: 0,
      };
      const wantsCancel = opts.requestedCancelScopes.includes(sc);
      if (wantsCancel && isWithinTrialRefundThreshold(usage)) {
        revokedScopes.push(sc);
      } else {
        keptScopes.push(sc);
        const childSpec = COMMERCIAL_CATALOG_17_V99[sc];
        retailSumKeptVnd += childSpec ? childSpec.retailPriceVnd : 0;
      }
    }
    if (revokedScopes.length > 0 && allScopes.includes("plus_utility")) {
      revokedScopes.push("plus_utility");
    }
    const refundAmount = Math.max(0, opts.actualCashPaidVnd - retailSumKeptVnd);
    if (refundAmount > 0 && revokedScopes.length > 0) {
      const ratio = refundAmount / Math.max(1, opts.actualCashPaidVnd);
      return {
        eligible: true,
        refundKind: "partial_combo_14d",
        refundAmountVnd: refundAmount,
        revokedScopes,
        keptScopes,
        clawbackTripwireCreditVnd: opts.grantedTripwireCreditVnd ?? 0,
        clawbackAffiliateCommissionVnd: Math.round((opts.grantedAffiliateCommissionVnd ?? 0) * ratio),
        clawbackTeacherShuffleCredits: Math.round((opts.grantedTeacherShuffleCredits ?? 0) * ratio),
      };
    }
  }

  return {
    eligible: false,
    refundKind: "denied",
    refundAmountVnd: 0,
    revokedScopes: [],
    keptScopes: [...allScopes],
    clawbackTripwireCreditVnd: 0,
    clawbackAffiliateCommissionVnd: 0,
    clawbackTeacherShuffleCredits: 0,
  };
}

/** Ghi đơn hàng hoặc gói Duo (2 học sinh độc lập) thành các dòng `student_entitlements` tách biệt trong SQLite. */
export function grantCommercialOrderEntitlementsDb(
  rawSqlite: { query: (q: string) => { all: (...p: any[]) => any[]; run: (...p: any[]) => any } },
  opts: {
    orderId: string;
    productCode: string;
    studentIds: readonly number[]; // 1 HS cho gói lẻ, 2 HS độc lập cho gói Đôi Bạn (Duo)
    paidAmountVnd: number;
    paidAtMs: number;
    sourceKind?: "sepay_order" | "bundle_order" | "teacher_grant" | "financial_aid";
    customCycleDays?: number;
  },
): number[] {
  const spec = COMMERCIAL_CATALOG_17_V99[opts.productCode];
  if (!spec) throw new Error(`Unknown productCode: ${opts.productCode}`);
  const sourceKind =
    opts.sourceKind ?? (spec.decomposedScopes.length > 1 ? "bundle_order" : "sepay_order");
  const bundleOrderId = spec.decomposedScopes.length > 1 ? opts.orderId : null;
  const insertedIds: number[] = [];

  for (const studentId of opts.studentIds) {
    for (const rawScope of spec.decomposedScopes) {
      const scopeId =
        opts.productCode === "teacher_offline_class" ? `class_grant:${opts.orderId}` : rawScope;
      // Kiểm tra dòng cùng nguồn SePay đang còn hạn để cộng nối đuôi (queue)
      let sameSourceExp = 0;
      if (sourceKind === "sepay_order" || sourceKind === "bundle_order") {
        const existing = rawSqlite
          .query(
            `SELECT MAX(expires_at_ms) AS max_exp FROM student_entitlements
             WHERE student_id = ? AND scope_id = ? AND status = 'active'
               AND source_kind IN ('sepay_order', 'bundle_order')`,
          )
          .all(studentId, scopeId)[0] as { max_exp?: number | null } | undefined;
        sameSourceExp = Number(existing?.max_exp ?? 0);
      }
      const expiresAtMs = computeProductExpiresAtMs(
        opts.productCode,
        opts.paidAtMs,
        sameSourceExp,
        opts.customCycleDays,
      );
      const hideSensitive = sourceKind === "financial_aid" ? 1 : 0;
      const res = rawSqlite
        .query(
          `INSERT INTO student_entitlements (
            student_id, scope_id, source_kind, source_ref_id, bundle_order_id, ai_tier, status,
            starts_at_ms, expires_at_ms, paid_amount_vnd, pause_count, max_pauses,
            freeze_used_ms, max_freeze_ms, hide_sensitive_label, row_ver, updated_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, 0, ?, 0, ?, ?, 1, ?)`,
        )
        .run(
          studentId,
          scopeId,
          sourceKind,
          opts.orderId,
          bundleOrderId,
          spec.aiTier,
          opts.paidAtMs,
          expiresAtMs,
          Math.round(opts.paidAmountVnd / Math.max(1, opts.studentIds.length)),
          spec.maxPauses,
          spec.maxFreezeDays * DAY_MS,
          hideSensitive,
          opts.paidAtMs,
        );
      insertedIds.push(Number(res.lastInsertRowid ?? 0));
    }
  }
  return insertedIds;
}

/** Thu hồi độc lập đúng 1 nguồn (`source_kind + source_ref_id`), tăng `entitlement_ver++`, giữ nguyên 100% gói khác. */
export function revokeEntitlementBySourceDb(
  rawSqlite: { query: (q: string) => { run: (...p: any[]) => any; all: (...p: any[]) => any[] } },
  opts: { studentId: number; sourceKind: string; sourceRefId: string; nowMs: number },
): { revokedRows: number; newEntitlementVer: number } {
  const upd = rawSqlite
    .query(
      `UPDATE student_entitlements
          SET status = 'revoked', row_ver = row_ver + 1, updated_at_ms = ?
        WHERE student_id = ? AND source_kind = ? AND source_ref_id = ? AND status IN ('active', 'on_leave')`,
    )
    .run(opts.nowMs, opts.studentId, opts.sourceKind, opts.sourceRefId);
  rawSqlite
    .query(`UPDATE students SET entitlement_ver = COALESCE(entitlement_ver, 1) + 1 WHERE id = ?`)
    .run(opts.studentId);
  const st = rawSqlite
    .query(`SELECT entitlement_ver FROM students WHERE id = ?`)
    .all(opts.studentId)[0] as { entitlement_ver?: number } | undefined;
  return {
    revokedRows: Number(upd.changes ?? 0),
    newEntitlementVer: Number(st?.entitlement_ver ?? 2),
  };
}
