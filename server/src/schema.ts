import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const courses = sqliteTable("courses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  grade: text("grade").notNull(),
  description: text("description").notNull().default(""),
  priceVnd: integer("price_vnd").notNull().default(0),
  status: text("status", { enum: ["draft", "published"] }).notNull().default("draft"),
  // Đa giáo viên (Giai đoạn 1): chủ sở hữu (lớp) của khóa học — 0 = chủ
  // app (Alpha), N > 0 = id trong bảng teachers. Khóa học = "lớp học":
  // mỗi lớp có mã lớp 6 ký tự duy nhất để học sinh nhập xin vào, và công
  // tắc tự động duyệt (mặc định chờ giáo viên duyệt tay).
  ownerId: integer("owner_id").notNull().default(0),
  classCode: text("class_code"),
  autoApprove: integer("auto_approve", { mode: "boolean" }).notNull().default(false),
  // Phân tầng sản phẩm 4 tầng (migration 0077)
  productKind: text("product_kind", { enum: ["exam_pack", "self_paced_course", "class_course"] }).notNull().default("class_course"),
  packageTier: text("package_tier", { enum: ["exam_only", "exam_pro", "self_paced_plus", "class_full"] }).notNull().default("class_full"),
  featuresJson: text("features_json").notNull().default("{}"),
  schoolYear: text("school_year").notNull().default("2026-2027"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const lessons = sqliteTable("lessons", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  position: integer("position").notNull().default(0),
  durationMinutes: integer("duration_minutes").notNull().default(0),
  videoBlobKey: text("video_blob_key"),
  videoUrl: text("video_url"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const questions = sqliteTable("questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  lessonId: integer("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
  prompt: text("prompt").notNull(),
  optionA: text("option_a").notNull(),
  optionB: text("option_b").notNull(),
  optionC: text("option_c").notNull(),
  optionD: text("option_d").notNull(),
  correctIndex: integer("correct_index").notNull(),
  explanation: text("explanation").notNull().default(""),
  topic: text("topic").notNull().default("Chưa phân loại"),
  position: integer("position").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  learnerName: text("learner_name").notNull(),
  learnerEmail: text("learner_email").notNull(),
  amountVnd: integer("amount_vnd").notNull(),
  status: text("status", { enum: ["pending", "paid"] }).notNull().default("pending"),
  // Thanh toán tự động qua SePay (migration 0052): mã đơn duy nhất để học
  // sinh ghi vào nội dung chuyển khoản; hạn 24 giờ tính từ lúc tạo đơn;
  // thời điểm học sinh bấm "Đã chuyển khoản"; giao dịch SePay đã khớp;
  // mã kích hoạt đã cấp cho đơn này; kênh thanh toán (manual = giáo viên
  // xác nhận tay, sepay = webhook tự động).
  orderCode: text("order_code"),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  claimedPaidAt: integer("claimed_paid_at", { mode: "timestamp_ms" }),
  sepayTransactionId: text("sepay_transaction_id"),
  activationCodeId: integer("activation_code_id").references(() => activationCodes.id, { onDelete: "set null" }),
  paidVia: text("paid_via", { enum: ["manual", "sepay"] }).notNull().default("manual"),
  // Guest checkout 1 bước & chống chiếm tài khoản (migration 0077)
  guestGrade: text("guest_grade").notNull().default(""),
  packageTier: text("package_tier").notNull().default(""),
  claimTokenHash: text("claim_token_hash").notNull().default(""),
  claimTokenUsedAt: integer("claim_token_used_at"),
  emailExistedAtCreate: integer("email_existed_at_create").notNull().default(0),
  // Lưu vết mã giảm giá / Đại sứ Giáo viên (migration 0078)
  promoCode: text("promo_code").notNull().default(""),
  originalAmountVnd: integer("original_amount_vnd").notNull().default(0),
  discountAmountVnd: integer("discount_amount_vnd").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  // Giao diện sáng/tối của admin/chủ sở hữu (migration 0056): mặc định
  // sáng; chỉ đổi khi chính admin bấm nút, lưu theo tài khoản.
  ownerThemeMode: text("owner_theme_mode", { enum: ["light", "dark"] }).notNull().default("light"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Hướng dẫn thanh toán riêng của từng giáo viên (migration 0045 — trước
// đây chỉ có 1 bản chung ở settings.payment_instructions): teacherId 0 =
// chủ sở hữu, N > 0 = id trong bảng teachers. Không đặt FK (teacherId 0
// không có hàng trong bảng teachers). Học sinh mở khóa của giáo viên nào
// thì thấy hướng dẫn của đúng giáo viên đó (tài khoản nhận tiền khác nhau).
export const teacherPaymentInstructions = sqliteTable("teacher_payment_instructions", {
  teacherId: integer("teacher_id").primaryKey(),
  paymentInstructions: text("payment_instructions").notNull().default(""),
  // Thông tin ngân hàng nhận tiền (migration 0052, thanh toán SePay):
  // tên ngân hàng + mã BIN + số tài khoản + tên chủ tài khoản để dựng mã
  // VietQR bằng code thuần. Không lưu mật khẩu/OTP ngân hàng.
  bankName: text("bank_name").notNull().default(""),
  bankBin: text("bank_bin").notNull().default(""),
  bankAccountNumber: text("bank_account_number").notNull().default(""),
  bankAccountHolder: text("bank_account_holder").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Nhật ký webhook SePay (migration 0052): mỗi giao dịch SePay chỉ xử lý
// 1 lần — sepayTransactionId UNIQUE (mã giao dịch SePay giữ nguyên qua
// mọi lần gửi lại/gửi tay). status: received | fulfilled | duplicate |
// no_match | underpaid | wrong_account | expired | no_bank_config.
// payloadJson giữ nguyên body webhook để đối soát tay khi cần.
export const sepayWebhookLogs = sqliteTable("sepay_webhook_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sepayTransactionId: text("sepay_transaction_id").notNull().unique(),
  orderId: integer("order_id"),
  status: text("status").notNull(),
  amount: integer("amount").notNull().default(0),
  note: text("note").notNull().default(""),
  payloadJson: text("payload_json").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const schools = sqliteTable("schools", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  province: text("province").notNull(),
  ward: text("ward").notNull(),
  name: text("name").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const courseRegistrationLinks = sqliteTable("course_registration_links", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const students = sqliteTable("students", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  className: text("class_name").notNull().default(""),
  email: text("email").unique(),
  accessCodeHash: text("access_code_hash").notNull().unique(),
  // Mật khẩu đăng nhập (migration 0048, Alpha 08/12): chỉ lưu BĂM bcrypt
  // (Bun.password.hash, cost 10 — cùng cách mật khẩu owner/link đề),
  // KHÔNG BAO GIỜ lưu chữ thường. NULL = chưa đặt mật khẩu (tài khoản cũ).
  passwordHash: text("password_hash"),
  // Đa giáo viên: giáo viên đã tạo hồ sơ học sinh này (0 = chủ app). Học
  // sinh vẫn có thể thuộc lớp của nhiều giáo viên khác qua ghi danh
  // (class_memberships); cột này chỉ ghi "ai tạo hồ sơ" để giáo viên tạo
  // vẫn thấy học sinh của mình trước khi xếp lớp.
  ownerId: integer("owner_id").notNull().default(0),
  province: text("province").notNull().default(""),
  ward: text("ward").notNull().default(""),
  schoolName: text("school_name").notNull().default(""),
  schoolId: integer("school_id").references(() => schools.id, { onDelete: "set null" }),
  // Hồ sơ cá nhân hóa (migration 0042, Alpha 04/12): khối lớp "10"/"11"/
  // "12" (khác className là tên lớp kiểu "12A1"); điểm kiểm tra Toán gần
  // nhất thang 10 (NULL = chưa có — thang 5 mức tính bằng proxy trung bình
  // điểm đã nộp như cũ); mục đích "midterm" | "final" | "reference";
  // kỳ thi quan tâm (chỉ khối 12) lưu JSON ["tn","vact","dgnl"].
  grade: text("grade").notNull().default(""),
  latestMathScore: real("latest_math_score"),
  purpose: text("purpose").notNull().default(""),
  examInterests: text("exam_interests").notNull().default("[]"),
  profileCompleted: integer("profile_completed", { mode: "boolean" }).notNull().default(false),
  // Thông báo đẩy FCM (migration 0051, Alpha 10/12): nhắc học hằng ngày
  // (bật + giờ nhắc, mặc định 19:00), nhắc kỳ thi, thông báo lớp; ngày
  // nhắc lần cuối (YYYY-MM-DD, giờ VN) để không gửi trùng trong ngày.
  pushReminderEnabled: integer("push_reminder_enabled", { mode: "boolean" }).notNull().default(true),
  pushReminderTime: text("push_reminder_time").notNull().default("19:00"),
  pushExamReminders: integer("push_exam_reminders", { mode: "boolean" }).notNull().default(true),
  pushAnnouncements: integer("push_announcements", { mode: "boolean" }).notNull().default(true),
  // Giao diện sáng/tối riêng của học sinh (migration 0056), mặc định sáng.
  themeMode: text("theme_mode", { enum: ["light", "dark"] }).notNull().default("light"),
  // Khảo sát năng lực đầu vào (migration 0059, Alpha 14/12): điểm Toán
  // gần nhất + nhãn kỳ thi, học lực suy từ điểm, mảng mạnh/yếu tự chọn
  // (JSON mã miền trong adaptive/intake.ts), nhận xét lộ trình AI cache.
  recentMathScore: real("recent_math_score"),
  recentMathScoreLabel: text("recent_math_score_label").notNull().default(""),
  academicTier: text("academic_tier").notNull().default(""),
  strongDomainsJson: text("strong_domains_json").notNull().default("[]"),
  weakDomainsJson: text("weak_domains_json").notNull().default("[]"),
  intakeCompleted: integer("intake_completed", { mode: "boolean" }).notNull().default(false),
  intakeAiNote: text("intake_ai_note").notNull().default(""),
  // Cam kết lộ trình 3 tab & neo tiến độ học trên lớp (migration 0066).
  commitmentCompleted: integer("commitment_completed", { mode: "boolean" }).notNull().default(false),
  targetMathScore: real("target_math_score"),
  currentAlgebraCode: text("current_algebra_code").notNull().default(""),
  currentGeometryCode: text("current_geometry_code").notNull().default(""),
  progressAnchoredAt: integer("progress_anchored_at", { mode: "timestamp_ms" }),
  upcomingExamKind: text("upcoming_exam_kind").notNull().default(""),
  upcomingExamDate: text("upcoming_exam_date").notNull().default(""),
  // Cờ đã xác nhận ngày thi 1 lần cho kỳ sắp tới (vd "2026-2027:HK1") — migration 0075.
  examDateConfirmedTerm: text("exam_date_confirmed_term").notNull().default(""),
  // Chế độ giao diện: 'exam_only' (luyện đề thuần) | 'roadmap' (lộ trình đầy đủ) — migration 0077.
  learningMode: text("learning_mode", { enum: ["exam_only", "roadmap"] }).notNull().default("roadmap"),
  lastPushReminderDate: text("last_push_reminder_date"),
  sessionEpoch: integer("session_epoch").notNull().default(1),
  status: text("status", { enum: ["active", "suspended", "pending_deletion", "shredded"] }).notNull().default("active"),
  entitlementVer: integer("entitlement_ver").notNull().default(1),
  gradeLockedAt: integer("grade_locked_at"),
  pendingDeleteUntilMs: integer("pending_delete_until_ms"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Mã đăng nhập một lần gửi qua email cho học sinh. Chỉ lưu mã băm để chấm;
// bản rõ chỉ được chủ sở hữu (giáo viên) xem trong lúc mã còn hiệu lực để hỗ
// trợ khi email chậm hoặc không tới.
export const studentLoginCodes = sqliteTable("student_login_codes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  codePlain: text("code_plain").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  usedAt: integer("used_at", { mode: "timestamp_ms" }),
  sentAt: integer("sent_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Phiên đăng nhập của học sinh sau khi nhập đúng mã email. Chỉ lưu băm của
// token; token gốc chỉ trả về một lần cho trình duyệt của học sinh.
export const studentSessions = sqliteTable("student_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  sessionEpoch: integer("session_epoch").notNull().default(1),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Token FCM của từng thiết bị để gửi thông báo đẩy (migration 0051).
// ownerType 'student' | 'teacher', ownerId là id trong bảng tương ứng.
// token UNIQUE: một thiết bị chỉ thuộc về một người — đăng ký lại thì
// chuyển chủ (xóa hàng cũ). Token FCM không phải mật khẩu nhưng vẫn là
// định danh thiết bị: không bao giờ trả về phía trình duyệt.
export const pushTokens = sqliteTable("push_tokens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerType: text("owner_type", { enum: ["student", "teacher"] }).notNull(),
  ownerId: integer("owner_id").notNull(),
  platform: text("platform", { enum: ["android", "ios", "web"] }).notNull().default("android"),
  token: text("token").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Nhắc kỳ thi đã gửi (migration 0051): mỗi (học sinh, kỳ thi, mốc 7/1
// ngày trước thi, ngày gửi) chỉ gửi 1 lần — chạy cron trùng cũng không
// gửi trùng. examId: 'vact-1' | 'tot-nghiep'.
export const pushExamRemindersSent = sqliteTable("push_exam_reminders_sent", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  examId: text("exam_id").notNull(),
  daysBefore: integer("days_before").notNull(),
  sentDate: text("sent_date").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Hộp thư thông báo của học sinh (migration 0054): mỗi thông báo giáo
// viên gửi cho lớp được lưu lại để học sinh mở xem trong app bất cứ lúc
// nào, không phụ thuộc thông báo đẩy FCM (web không nhận push). Học sinh
// chỉ đọc thông báo của lớp mình đã vào (class_memberships approved).
export const classAnnouncements = sqliteTable("class_announcements", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const examScores = sqliteTable("exam_scores", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  testName: text("test_name").notNull(),
  scoreHundredths: integer("score_hundredths").notNull(),
  maxScoreHundredths: integer("max_score_hundredths").notNull(),
  weakTopic: text("weak_topic").notNull().default(""),
  takenOn: text("taken_on").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const quizAttempts = sqliteTable("quiz_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  lessonId: integer("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  total: integer("total").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const quizAttemptAnswers = sqliteTable("quiz_attempt_answers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  attemptId: integer("attempt_id").notNull().references(() => quizAttempts.id, { onDelete: "cascade" }),
  questionId: integer("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  selectedIndex: integer("selected_index").notNull(),
  correct: integer("correct", { mode: "boolean" }).notNull().default(false),
  topic: text("topic").notNull(),
});

export const submissionAnalyses = sqliteTable("submission_analyses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  testName: text("test_name").notNull(),
  imageBlobKey: text("image_blob_key").notNull(),
  scoreText: text("score_text").notNull().default(""),
  summary: text("summary").notNull(),
  overallAdvice: text("overall_advice").notNull(),
  status: text("status", { enum: ["complete", "partial", "unreadable"] }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const analysisFindings = sqliteTable("analysis_findings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  analysisId: integer("analysis_id").notNull().references(() => submissionAnalyses.id, { onDelete: "cascade" }),
  questionLabel: text("question_label").notNull().default(""),
  topic: text("topic").notNull(),
  evidence: text("evidence").notNull(),
  advice: text("advice").notNull(),
  confidence: text("confidence", { enum: ["high", "medium", "low"] }).notNull(),
  recommendedLessonId: integer("recommended_lesson_id").references(() => lessons.id, { onDelete: "set null" }),
});

export const bankLessons = sqliteTable("bank_lessons", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  grade: text("grade").notNull(),
  ownerId: integer("owner_id").notNull().default(0),
  // Chương chứa bài học (ví dụ "Chương I: Mệnh đề và tập hợp"). Hàng cũ để
  // trống thì phía máy chủ tự suy ra chương theo số bài của SGK Kết nối tri
  // thức khi hiển thị và khi gửi danh mục cho bước phân tích.
  chapter: text("chapter").notNull().default(""),
  title: text("title").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const bankQuestions = sqliteTable("bank_questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  grade: text("grade").notNull(),
  lesson: text("lesson").notNull(),
  questionType: text("question_type", { enum: ["multiple_choice", "true_false", "short_answer", "essay"] }).notNull(),
  level: integer("level").notNull(),
  promptTex: text("prompt_tex").notNull(),
  optionsJson: text("options_json").notNull().default("[]"),
  answerTex: text("answer_tex").notNull().default(""),
  explanationTex: text("explanation_tex").notNull().default(""),
  tags: text("tags").notNull().default(""),
  status: text("status", { enum: ["approved", "draft"] }).notNull().default("approved"),
  // Công khai / riêng tư (migration 0044): câu riêng tư chỉ chủ sở hữu
  // thấy trong ngân hàng; sinh đề/làm bài vẫn dùng cả hai loại của đúng
  // owner nên không đổi hành vi làm bài.
  visibility: text("visibility", { enum: ["public", "public_free", "enrolled", "private"] }).notNull().default("public"),
  // Đề chung của nhóm câu (migration 0047): nội dung sau dòng tiêu đề
  // "Dựa vào thông tin dưới đây để trả lời các câu hỏi từ X đến Y"
  // (vd "Cho hàm số $y = x^3 + x^2 + mx + 1$."), KHÔNG gồm dòng tiêu đề.
  // Mỗi câu trong nhóm đều mang đề chung để tự đứng được trong ngân
  // hàng, đổi câu và đề luyện; trang đề gom các câu liên tiếp cùng đề
  // chung lại và hiện đề chung một lần. Rỗng = câu đứng một mình.
  sharedStemTex: text("shared_stem_tex").notNull().default(""),
  // Hướng dẫn bấm máy Casio (migration 0072): câu nền SGK KNTT gắn mã kỹ
  // năng dùng chung (vd BM_KNTT_12_03); nhiều câu cùng lớp thao tác chỉ
  // trỏ chung một mã, không quay video trùng. storefrontFeatured do
  // Admin bật/tắt để ghim câu nền ra Mặt tiền /luyen-bam-may.
  hasCasioGuide: integer("has_casio_guide", { mode: "boolean" }).notNull().default(false),
  casioSkillCode: text("casio_skill_code"),
  storefrontFeatured: integer("storefront_featured", { mode: "boolean" }).notNull().default(false),
  certaintyLevel: text("certainty_level", { enum: ["exact", "heuristic_warning"] }),
  disclaimerShort: text("disclaimer_short").notNull().default(""),
  disclaimerTex: text("disclaimer_tex").notNull().default(""),
  externalCode: text("external_code").unique(),
  // Tham chiếu 0, 1 hoặc nhiều Bài tập nền bấm máy SGK (mảng JSON mã code trong bảng casio_skills).
  casioSkillCodes: text("casio_skill_codes").notNull().default("[]"),
  auditCount: integer("audit_count").notNull().default(2),
  ownerId: integer("owner_id").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const bankImages = sqliteTable("bank_images", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  blobKey: text("blob_key").notNull().unique(),
  url: text("url").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const solutionVideos = sqliteTable("solution_videos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  // Loại video: chữa một bài toán cụ thể, nội dung bài học, luyện thi tốt
  // nghiệp hoặc liên quan kỳ thi V-ACT. Video cũ mặc định là bài giải.
  kind: text("kind", { enum: ["solution", "lesson", "exam_prep", "vact", "hsca", "sat"] }).notNull().default("solution"),
  // Chương trình / phạm vi của video khi không gắn một bài học cụ thể
  // (ví dụ "Lớp 10", "Luyện thi tốt nghiệp", "V-ACT") — chữ tự do.
  track: text("track").notNull().default(""),
  summary: text("summary").notNull().default(""),
  questionTex: text("question_tex").notNull().default(""),
  bankLessonId: integer("bank_lesson_id").references(() => bankLessons.id, { onDelete: "set null" }),
  // Công khai / riêng tư (migration 0044): học sinh chỉ thấy video công
  // khai; giáo viên chỉ thấy video riêng của chính mình.
  visibility: text("visibility", { enum: ["public", "private"] }).notNull().default("public"),
  // Câu ngân hàng mà video này chữa (NULL = video bài học / luyện thi
  // chung); xóa câu thì tự gỡ gắn (ON DELETE SET NULL).
  bankQuestionId: integer("bank_question_id").references(() => bankQuestions.id, { onDelete: "set null" }),
  ownerId: integer("owner_id").notNull().default(0),
  videoBlobKey: text("video_blob_key"),
  videoUrl: text("video_url"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const examMatrices = sqliteTable("exam_matrices", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  grade: text("grade").notNull(),
  durationMinutes: integer("duration_minutes").notNull().default(60),
  shuffleQuestions: integer("shuffle_questions", { mode: "boolean" }).notNull().default(true),
  shuffleOptions: integer("shuffle_options", { mode: "boolean" }).notNull().default(true),
  // Điểm từng phần của ma trận (JSON {"multiple_choice":3,"true_false":4,
  // "short_answer":2,"essay":1}) để bảng đặc tả tự tính % điểm theo mức.
  sectionPointsJson: text("section_points_json").notNull().default("{}"),
  ownerId: integer("owner_id").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const examMatrixRows = sqliteTable("exam_matrix_rows", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  matrixId: integer("matrix_id").notNull().references(() => examMatrices.id, { onDelete: "cascade" }),
  lesson: text("lesson").notNull(),
  questionType: text("question_type", { enum: ["multiple_choice", "true_false", "short_answer", "essay"] }).notNull(),
  level: integer("level").notNull(),
  quantity: integer("quantity").notNull(),
});

export const generatedExams = sqliteTable("generated_exams", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  matrixId: integer("matrix_id").references(() => examMatrices.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  grade: text("grade").notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  versionCode: text("version_code").notNull(),
  published: integer("published", { mode: "boolean" }).notNull().default(false),
  ownerId: integer("owner_id").notNull().default(0),
  // Mã chia sẻ đề cho giáo viên khác (đa giáo viên Giai đoạn 2 — fork):
  // giáo viên khác nhập mã này thì nhận được một bản sao của đề trong thư
  // viện của mình. Mã duy nhất trong từng bảng (index UNIQUE từng phần,
  // NULL không tính) và bộ sinh mã kiểm tra cả hai bảng library_exams +
  // generated_exams nên mã không bao giờ trùng giữa hai loại đề.
  shareCode: text("share_code"),
  // Dòng dõi của đề: "root" = sinh trực tiếp từ ma trận (đề Gốc);
  // "shuffled" = tạo bằng Trộn mã đề từ một đề gốc. Đề tạo trước khi có
  // các cột này mang lineage_kind = NULL (legacy) — phía máy chủ suy ra
  // hiển thị: đề đầu tiên của mỗi ma trận là Gốc, còn lại hiện "Trộn"
  // không kèm mã gốc (không bịa mã gốc khi không truy được).
  lineageKind: text("lineage_kind", { enum: ["root", "shuffled"] }),
  // Đề gốc mà bản trộn được trộn từ đó (đã giải về gốc xa nhất). Khi đề
  // gốc bị xóa, cột này tự về NULL (link mất) nhưng sourceVersionCode vẫn
  // giữ nguyên để nhãn "Trộn từ mã X" không đổi.
  sourceExamId: integer("source_exam_id"),
  sourceVersionCode: text("source_version_code"),
  // Đề luyện gợi ý (thuật toán phân tích chỗ yếu, migration 0041): đề
  // nháp do hệ thống tự tạo cho một học sinh, chờ giáo viên duyệt rồi mới
  // giao qua nhiệm vụ. NULL = đề thường (từ ma trận / trộn tay).
  practiceStudentId: integer("practice_student_id").references(() => students.id, { onDelete: "set null" }),
  // Bài học yếu nhất mà đề luyện này nhắm tới (nhãn hiển thị trong danh
  // sách gợi ý; các bài yếu khác nằm trong bản chụp phân tích).
  practiceLesson: text("practice_lesson").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (table) => [
  uniqueIndex("generated_exams_share_code_unique").on(table.shareCode).where(sql`${table.shareCode} IS NOT NULL`),
]);

// Bản chụp phân tích chỗ yếu của một học sinh (thuật toán thuần code,
// migration 0041): tính lại sau mỗi lần nộp bài qua link và mỗi lần giáo
// viên bấm phân tích; chỉ một dòng mới nhất cho mỗi học sinh. analysisJson
// giữ nguyên đối tượng trả về của analyzeStudentWeakness để giáo viên xem
// lại mà không cần tính lại.
export const studentWeaknessSnapshots = sqliteTable("student_weakness_snapshots", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  analysisJson: text("analysis_json").notNull(),
  computedAt: integer("computed_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (table) => [
  uniqueIndex("student_weakness_snapshots_student_unique").on(table.studentId),
]);

export const generatedExamQuestions = sqliteTable("generated_exam_questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  examId: integer("exam_id").notNull().references(() => generatedExams.id, { onDelete: "cascade" }),
  bankQuestionId: integer("bank_question_id").notNull().references(() => bankQuestions.id, { onDelete: "restrict" }),
  position: integer("position").notNull(),
  optionOrderJson: text("option_order_json").notNull().default("[]"),
});

// Mỗi lần học sinh đăng nhập thành công (bằng mã email hoặc mã học sinh dự
// phòng) ghi một dòng: thời gian, cách đăng nhập, loại thiết bị và vị trí
// tương đối. Vị trí chỉ ở mức tương đối suy từ múi giờ/khu vực mạng của
// thiết bị (locationHint do trình duyệt gửi lên) — không có tọa độ chính xác.
export const studentLoginEvents = sqliteTable("student_login_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  method: text("method", { enum: ["email_code", "access_code", "password"] }).notNull().default("email_code"),
  deviceType: text("device_type", { enum: ["phone", "tablet", "computer", "unknown"] }).notNull().default("unknown"),
  deviceLabel: text("device_label").notNull().default(""),
  userAgent: text("user_agent").notNull().default(""),
  timezone: text("timezone").notNull().default(""),
  locationHint: text("location_hint").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Tiến độ xem kho video của từng học sinh: đã mở video nào, mở mấy lần,
// xem gần nhất lúc nào và đã đánh dấu xem xong hay chưa.
export const studentVideoProgress = sqliteTable("student_video_progress", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  videoId: integer("video_id").notNull().references(() => solutionVideos.id, { onDelete: "cascade" }),
  watchCount: integer("watch_count").notNull().default(1),
  completedAt: integer("completed_at", { mode: "timestamp_ms" }),
  lastWatchedAt: integer("last_watched_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Nhiệm vụ giáo viên giao (kiểu Duolingo): xem một video, làm một đề đã mở,
// luyện bài trắc nghiệm của một bài học, hoặc việc tự mô tả. Một nhiệm vụ
// có thể giao cho nhiều học sinh; trạng thái hoàn thành nằm ở từng phân công.
export const learningTasks = sqliteTable("learning_tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  instructions: text("instructions").notNull().default(""),
  kind: text("kind", { enum: ["video", "exam", "lesson_quiz", "custom"] }).notNull().default("custom"),
  videoId: integer("video_id").references(() => solutionVideos.id, { onDelete: "set null" }),
  examId: integer("exam_id").references(() => generatedExams.id, { onDelete: "set null" }),
  lessonId: integer("lesson_id").references(() => lessons.id, { onDelete: "set null" }),
  dueOn: text("due_on"),
  ownerId: integer("owner_id").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Thả tim / lưu lại của từng học sinh cho từng video trong kho (kiểu
// TikTok): trạng thái lưu phía máy chủ theo từng học sinh để tải lại trang
// vẫn còn; tổng lượt thả tim của mỗi video tính từ bảng này cho giáo viên.
export const studentVideoMarks = sqliteTable("student_video_marks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  videoId: integer("video_id").notNull().references(() => solutionVideos.id, { onDelete: "cascade" }),
  liked: integer("liked", { mode: "boolean" }).notNull().default(false),
  saved: integer("saved", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Phiên tải video theo từng mảnh: kênh action chỉ chở được một gói tin có
// giới hạn (file gửi nguyên khối bị lỗi "Noise encrypt error" ngay từ khoảng
// 19 MB), nên trình duyệt cắt file thành các mảnh ~1,5 MB và gửi lần lượt.
// Mỗi mảnh lưu tạm ở video_upload_chunks; khi đủ mảnh, máy chủ ghép lại
// thành blob hoàn chỉnh (blob_key) rồi xóa các mảnh. Phiên hoàn tất được
// addLesson / saveSolutionVideo "tiêu thụ" một lần để lấy blob_key.
export const videoUploadSessions = sqliteTable("video_upload_sessions", {
  id: text("id").primaryKey(),
  mimeType: text("mime_type").notNull(),
  totalSize: integer("total_size").notNull(),
  chunkCount: integer("chunk_count").notNull(),
  blobKey: text("blob_key"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const videoUploadChunks = sqliteTable("video_upload_chunks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  uploadId: text("upload_id").notNull().references(() => videoUploadSessions.id, { onDelete: "cascade" }),
  chunkIndex: integer("chunk_index").notNull(),
  dataBase64: text("data_base64").notNull(),
});

// Lịch sử khung chat "Trợ lý giáo viên" trong trang quản trị. Chỉ chủ sở hữu
// (hoặc vai Giáo viên) mới đọc/ghi được.
// payload_json giữ dữ liệu có cấu trúc đi kèm câu trả lời (ô thiếu của ma
// trận, bản nháp câu hỏi/nhiệm vụ chờ duyệt, yêu cầu xác nhận học sinh) để
// tải lại trang vẫn dựng lại được thẻ duyệt.
export const teacherChatMessages = sqliteTable("teacher_chat_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  role: text("role", { enum: ["user", "assistant"] }).notNull(),
  content: text("content").notNull(),
  kind: text("kind").notNull().default("answer"),
  payloadJson: text("payload_json").notNull().default("{}"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Mã kích hoạt bán khóa học (MVP bán thủ công): giáo viên thu tiền qua kênh
// riêng rồi cấp mã cho đúng một khóa. Mã lưu dạng băm để đối chiếu khi học
// sinh nhập, kèm bản rõ CHỈ để giáo viên xem/quản lý trong trang quản trị
// (giống cách mã đăng nhập học sinh lưu bản rõ hỗ trợ). Mã chỉ mở đúng
// khóa học cha của nó.
export const activationCodes = sqliteTable("activation_codes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull().unique(),
  codePlain: text("code_plain").notNull(),
  disabled: integer("disabled", { mode: "boolean" }).notNull().default(false),
  usedByStudentId: integer("used_by_student_id").references(() => students.id, { onDelete: "set null" }),
  usedAt: integer("used_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Ghi danh: học sinh đã mở một khóa (bằng mã kích hoạt). Một học sinh chỉ
// có một dòng cho một khóa — mã thứ hai cho cùng khóa bị chặn ở action.
export const courseEnrollments = sqliteTable("course_enrollments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  activationCodeId: integer("activation_code_id").references(() => activationCodes.id, { onDelete: "set null" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Hồ sơ hiển thị của giáo viên (avatar) — một hồ sơ duy nhất.
// avatar_kind: "mascot" = linh vật mặc định, "preset" = mẫu có sẵn theo
// avatar_preset, "upload" = ảnh tải lên (blob công khai avatar_blob_key).
export const teacherProfiles = sqliteTable("teacher_profiles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  avatarKind: text("avatar_kind").notNull().default("mascot"),
  avatarPreset: text("avatar_preset").notNull().default("mascot"),
  avatarBlobKey: text("avatar_blob_key"),
  // Hồ sơ cơ bản + trạng thái luồng chào mừng giáo viên mới. onboardingPending
  // = giáo viên (hoặc thao tác "làm lại hướng dẫn") đã mở lại luồng nên phải
  // hiện dù phạm vi đã có dữ liệu cũ; onboardingCompleted = đã hoàn tất.
  fullName: text("full_name").notNull().default(""),
  contactEmail: text("contact_email").notNull().default(""),
  school: text("school").notNull().default(""),
  department: text("department").notNull().default(""),
  phone: text("phone").notNull().default(""),
  onboardingCompleted: integer("onboarding_completed", { mode: "boolean" }).notNull().default(false),
  onboardingPending: integer("onboarding_pending", { mode: "boolean" }).notNull().default(false),
  onboardingClassesJson: text("onboarding_classes_json").notNull().default("[]"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Lịch sử làm việc của giáo viên: mỗi thao tác quản trị (tạo/sửa/xóa khóa
// học, câu hỏi, ma trận, đề, nhiệm vụ, mã kích hoạt…) ghi một dòng kèm
// thời gian, lưu bền vững để lần vào sau
// vẫn xem lại được trong khung phải trang giáo viên.
export const teacherWorkLog = sqliteTable("teacher_work_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  teacherId: integer("teacher_id").notNull().default(0),
  action: text("action").notNull(),
  detail: text("detail").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Lịch sử tìm kiếm toàn app của giáo viên (khung phải): từ khóa đã tìm,
// lưu bền để hiện lại "Tìm kiếm gần
// đây" — bấm là tìm lại ngay. Mỗi lần tìm cùng một từ khóa thì xóa dòng cũ
// và ghi dòng mới để từ khóa đó nhảy lên đầu danh sách.
export const teacherSearchHistory = sqliteTable("teacher_search_history", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  query: text("query").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Mỗi lần giáo viên mở hồ sơ một học sinh (từ danh sách, tìm kiếm toàn app
// hoặc mục Tìm & chọn) ghi một dòng. Mục "Tìm nhiều" bên dưới phần tìm kiếm
// học sinh tổng hợp từ bảng này để hiện
// sẵn những em giáo viên hay mở nhất, khỏi phải tìm đi tìm lại.
export const studentOpenEvents = sqliteTable("student_open_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Kết quả từng câu khi học sinh nộp một đề đã sinh từ ngân hàng: lưu lại
// đúng/sai theo từng câu hỏi ngân hàng để hồ sơ học sinh tính được tỉ lệ
// làm đúng theo bài học và theo 4 mức độ (Nhận biết / Thông hiểu / Vận
// dụng / Vận dụng cao) cho biểu đồ radar tiến bộ. Câu tự luận (correct =
// NULL) không tính vào tỉ lệ tự chấm.
export const studentExamAnswers = sqliteTable("student_exam_answers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  examId: integer("exam_id").notNull().references(() => generatedExams.id, { onDelete: "cascade" }),
  bankQuestionId: integer("bank_question_id").notNull().references(() => bankQuestions.id, { onDelete: "cascade" }),
  correct: integer("correct", { mode: "boolean" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// ===== Tích hợp Google Gemini API (chỉ phạm vi thật, chỉ giáo viên) =====
// API key Gemini do giáo viên tự cung cấp trong mục Cài đặt AI. Key lưu ở
// phía máy chủ để gọi API; phía client KHÔNG bao giờ nhận lại key đầy đủ —
// action chỉ trả về dạng che (đầu…cuối). Trạng thái + số lượt gọi do app tự
// đếm (calls_today theo ngày Asia/Saigon) để giáo viên thấy key nào gần hết
// lượt; hạn mức thật vẫn nằm ở AI Studio của Google. Nhiều key chỉ cộng dồn
// hạn mức khi mỗi key thuộc một project Google Cloud khác nhau — app xoay
// vòng các key đang bật và tự chuyển key khi gặp lỗi 429.
export const geminiApiKeys = sqliteTable("gemini_api_keys", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  label: text("label").notNull().default(""),
  keyPlain: text("key_plain").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  status: text("status", { enum: ["unknown", "ok", "rate_limited", "invalid", "error"] }).notNull().default("unknown"),
  lastError: text("last_error").notNull().default(""),
  callsToday: integer("calls_today").notNull().default(0),
  callsDate: text("calls_date").notNull().default(""),
  lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Bản ghi từng LẦN THỬ kiểm chứng key Gemini (thêm key mới hoặc bấm
// "Kiểm tra" trên key đã lưu) — kể cả lần thử THẤT BẠI, vốn trước đây
// không để lại dấu vết gì nên không chẩn đoán được lý do. Chỉ lưu dạng
// CHE của key (masked_key) và lý do kết quả; key đầy đủ KHÔNG bao giờ
// được ghi vào bảng này. outcome là mã lý do có cấu trúc: "ok" (qua
// kiểm tra), "rate_limited" (429, key vẫn được lưu), "invalid" (Google
// từ chối key), "privileged_unavailable" (tầng gọi Gemini bị chặn thật
// từ cách mở app hiện tại), "timeout" (Gemini phản hồi quá 30 giây khi
// model quá tải nên lượt gọi bị daemon cắt — KHÔNG phải lỗi cách mở
// app, phân biệt riêng từ bản sửa 05/11), "error" (lý do khác, xem
// message).
export const geminiKeyAttempts = sqliteTable("gemini_key_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  label: text("label").notNull().default(""),
  maskedKey: text("masked_key").notNull().default(""),
  source: text("source", { enum: ["add", "test"] }).notNull().default("add"),
  outcome: text("outcome", { enum: ["ok", "rate_limited", "invalid", "privileged_unavailable", "timeout", "error"] }).notNull(),
  httpStatus: integer("http_status").notNull().default(0),
  model: text("model").notNull().default(""),
  message: text("message").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Cấu hình AI dùng chung (một dòng duy nhất, id = 1): model Gemini đang
// chọn cho Trợ lý giáo viên và Cách 1 (Nhập từ nguồn).
export const geminiSettings = sqliteTable("gemini_settings", {
  id: integer("id").primaryKey(),
  model: text("model").notNull().default("gemini-flash-latest"),
  // Bật/tắt cả hãng trong chuỗi AI (migration 0061): tắt thì router bỏ
  // qua hãng này và chuyển sang hãng kế tiếp; mặc định bật.
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// ===== Tích hợp Groq API (dự phòng sau Gemini, chỉ phạm vi thật) =====
// Groq là hãng AI thứ hai, chạy DỰ PHÒNG sau Gemini: chuỗi gọi là Gemini
// trước (khi có key Gemini đang bật); Gemini quá tải (503/high demand)
// hoặc hết lượt (429) — hoặc chưa có key Gemini nào — thì lượt gọi chuyển
// sang Groq với cùng yêu cầu. Key Groq do giáo viên tự cung cấp trong mục
// Cài đặt AI, theo đúng nguyên tắc của key Gemini: chỉ chủ sở hữu,
// kiểm chứng bằng một lượt gọi tối thiểu TRƯỚC
// khi lưu, client chỉ thấy dạng che. Giới hạn Groq tính theo TÀI KHOẢN
// (30 lượt/phút, 8.000 token/phút ở gói miễn phí) nên nhiều key cùng một
// tài khoản không cộng dồn hạn mức — kho key vẫn giữ để giáo viên có thể
// để key của các tài khoản khác nhau.
export const groqApiKeys = sqliteTable("groq_api_keys", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  label: text("label").notNull().default(""),
  keyPlain: text("key_plain").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  status: text("status", { enum: ["unknown", "ok", "rate_limited", "invalid", "error"] }).notNull().default("unknown"),
  lastError: text("last_error").notNull().default(""),
  callsToday: integer("calls_today").notNull().default(0),
  callsDate: text("calls_date").notNull().default(""),
  lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Nhật ký lần thử kiểm chứng key Groq — cùng quy tắc với
// gemini_key_attempts: CHỈ lưu dạng che của key và lý do có cấu trúc,
// không bao giờ lưu key đầy đủ.
export const groqKeyAttempts = sqliteTable("groq_key_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  label: text("label").notNull().default(""),
  maskedKey: text("masked_key").notNull().default(""),
  source: text("source", { enum: ["add", "test"] }).notNull().default("add"),
  outcome: text("outcome", { enum: ["ok", "rate_limited", "invalid", "privileged_unavailable", "timeout", "error"] }).notNull(),
  httpStatus: integer("http_status").notNull().default(0),
  model: text("model").notNull().default(""),
  message: text("message").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Cấu hình Groq dùng chung (một dòng duy nhất, id = 1): model Groq đang
// chọn cho các lượt gọi dự phòng.
export const groqSettings = sqliteTable("groq_settings", {
  id: integer("id").primaryKey(),
  model: text("model").notNull().default("gpt-oss-120b"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// ===== Tích hợp OpenRouter API (dự phòng cuối sau Gemini → Groq) =====
// OpenRouter là hãng AI thứ ba, chạy ở cuối chuỗi dự phòng: Gemini trước,
// Groq thứ hai, OpenRouter cuối khi hai hãng kia quá tải/hết lượt/timeout
// hoặc chưa có key. Key OpenRouter do giáo viên tự cung cấp trong mục Cài
// đặt AI, theo đúng nguyên tắc của key Gemini/Groq: chỉ chủ sở hữu,
// kiểm chứng bằng một lượt gọi tối thiểu TRƯỚC
// khi lưu, client chỉ thấy dạng che. App CHỈ dùng model ":free" (0đ/token)
// của OpenRouter; gói miễn phí giới hạn khoảng 20 lượt/phút và 50
// lượt/ngày cho các model miễn phí, nên mọi lượt gọi OpenRouter đi qua
// hàng đợi điều tiết và bộ đếm lượt trong ngày (calls_today) để không đốt
// hết hạn mức ngày vào các lần thử lại.
export const openrouterApiKeys = sqliteTable("openrouter_api_keys", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  label: text("label").notNull().default(""),
  keyPlain: text("key_plain").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  status: text("status", { enum: ["unknown", "ok", "rate_limited", "invalid", "error"] }).notNull().default("unknown"),
  lastError: text("last_error").notNull().default(""),
  callsToday: integer("calls_today").notNull().default(0),
  callsDate: text("calls_date").notNull().default(""),
  lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Nhật ký lần thử kiểm chứng key OpenRouter — cùng quy tắc với
// gemini_key_attempts/groq_key_attempts: CHỈ lưu dạng che của key và lý
// do có cấu trúc, không bao giờ lưu key đầy đủ.
export const openrouterKeyAttempts = sqliteTable("openrouter_key_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  label: text("label").notNull().default(""),
  maskedKey: text("masked_key").notNull().default(""),
  source: text("source", { enum: ["add", "test"] }).notNull().default("add"),
  outcome: text("outcome", { enum: ["ok", "rate_limited", "invalid", "privileged_unavailable", "timeout", "error"] }).notNull(),
  httpStatus: integer("http_status").notNull().default(0),
  model: text("model").notNull().default(""),
  message: text("message").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Cấu hình OpenRouter dùng chung (một dòng duy nhất, id = 1): model
// ":free" đang chọn cho các lượt gọi dự phòng cuối. Giáo viên tự sửa
// được model (bất kỳ model id nào kết thúc bằng ":free") vì danh sách
// model miễn phí của OpenRouter thay đổi nhanh.
export const openrouterSettings = sqliteTable("openrouter_settings", {
  id: integer("id").primaryKey(),
  model: text("model").notNull().default("nvidia/nemotron-3.5-super-vl:free"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// FreeLLMAPI — router tự host trên chính máy chủ này (container
// freellmapi, cổng 3001, chỉ nghe nội bộ), gom các key miễn phí của nhiều
// hãng (Gemini, Groq, Cerebras, Mistral, OpenRouter…) sau một đầu API
// chuẩn OpenAI duy nhất và tự chuyển hãng khi hết quota. App chỉ lưu MỘT
// key thống nhất của FreeLLMAPI (bắt đầu bằng "freellmapi-", lấy trong
// dashboard FreeLLMAPI); các key của từng hãng do giáo viên tự thêm trong
// dashboard FreeLLMAPI, app không quản lý. Khi chưa có key thống nhất
// nào, chuỗi AI bỏ qua FreeLLMAPI và rơi xuống OpenRouter như cũ. Đây là
// đường thứ 4 trong chuỗi: Gemini Web (Pro) → Gemini API → Groq →
// FreeLLMAPI → OpenRouter.
export const freellmapiApiKeys = sqliteTable("freellmapi_api_keys", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  label: text("label").notNull().default(""),
  keyPlain: text("key_plain").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  status: text("status", { enum: ["unknown", "ok", "rate_limited", "invalid", "error"] }).notNull().default("unknown"),
  lastError: text("last_error").notNull().default(""),
  callsToday: integer("calls_today").notNull().default(0),
  callsDate: text("calls_date").notNull().default(""),
  lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const freellmapiKeyAttempts = sqliteTable("freellmapi_key_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  label: text("label").notNull().default(""),
  maskedKey: text("masked_key").notNull().default(""),
  source: text("source", { enum: ["add", "test"] }).notNull().default("add"),
  outcome: text("outcome", { enum: ["ok", "rate_limited", "invalid", "privileged_unavailable", "timeout", "error"] }).notNull(),
  httpStatus: integer("http_status").notNull().default(0),
  model: text("model").notNull().default(""),
  message: text("message").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const freellmapiSettings = sqliteTable("freellmapi_settings", {
  id: integer("id").primaryKey(),
  model: text("model").notNull().default("auto"),
  // Địa chỉ đầu API của router. Mặc định là tên dịch vụ Docker trong
  // mạng nội bộ (app container gọi freellmapi:3001); nếu chạy app trực
  // tiếp trên máy chủ (không qua Docker) thì đổi thành
  // http://127.0.0.1:3001/v1 trong Cài đặt AI.
  baseUrl: text("base_url").notNull().default("http://freellmapi:3001/v1"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  // Model/chain vision RIÊNG cho lượt gọi có ảnh (migration 0061): mặc
  // định chain đặt tên "vision" trong dashboard FreeLLMAPI (chỉ gồm
  // model đọc được ảnh); lượt ảnh không bao giờ dùng model auto/fusion
  // dùng chung chain chữ/ảnh.
  visionModel: text("vision_model").notNull().default("auto:vision"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// ===== Tích hợp Gemini Web (Pro) qua cầu nối trên máy giáo viên =====
// "Gemini Web (Pro)" là nhà cung cấp AI chạy ĐẦU chuỗi (trước cả Gemini
// API): app không chạy trình duyệt và không giữ cookie Google — app chỉ
// gọi HTTP tới một cầu nối (bridge) riêng chạy trên máy của giáo viên
// (file gemini-web-bridge.mjs: Playwright + Chromium với profile cố định
// đã đăng nhập sẵn tài khoản Google có gói Gemini Pro, mở
// gemini.google.com, gõ câu hỏi vào khung chat, chờ trả lời xong rồi trả
// text về). Hợp đồng cầu nối cố định: GET /health → { ok, loggedIn };
// POST /ask (header X-Bridge-Secret) body { prompt } → { ok, text } hoặc
// { ok: false, error }. Cấu hình ở đây theo đúng nguyên tắc của kho key:
// chỉ chủ sở hữu, kiểm chứng bằng probe
// GET /health TRƯỚC khi lưu (probe-before-save), client chỉ thấy dạng che
// của Bridge Secret. probe_ok = 1 nghĩa là lần probe gần nhất (lúc lưu
// hoặc lúc bấm "Kiểm tra") cho thấy cầu nối sống VÀ đang đăng nhập —
// chuỗi gọi AI chỉ thử cầu nối khi probe_ok = 1; cầu nối lỗi/timeout/
// văng đăng nhập giữa chừng thì lượt gọi tự chuyển sang Gemini API.
export const geminiWebSettings = sqliteTable("gemini_web_settings", {
  id: integer("id").primaryKey(),
  bridgeUrl: text("bridge_url").notNull().default(""),
  secretPlain: text("secret_plain").notNull().default(""),
  probeOk: integer("probe_ok", { mode: "boolean" }).notNull().default(false),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  status: text("status", { enum: ["unknown", "ok", "not_logged_in", "error"] }).notNull().default("unknown"),
  lastError: text("last_error").notNull().default(""),
  callsToday: integer("calls_today").notNull().default(0),
  callsDate: text("calls_date").notNull().default(""),
  lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  lastProbedAt: integer("last_probed_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Nhật ký lần thử cầu nối Gemini Web (lưu cấu hình / kiểm tra lại / lượt
// gọi trong chuỗi AI) — cùng quy tắc với các bảng *_key_attempts: CHỈ
// lưu dạng che của Bridge Secret và lý do có cấu trúc, không bao giờ lưu
// secret đầy đủ. outcome: "ok" (cầu nối sống + đang đăng nhập / gọi
// thành công), "not_logged_in" (cầu nối sống nhưng đã văng khỏi tài
// khoản Google), "unreachable" (không kết nối được tới cầu nối),
// "timeout" (cầu nối phản hồi quá ngân sách giây), "error" (lý do khác).
export const geminiWebAttempts = sqliteTable("gemini_web_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  maskedSecret: text("masked_secret").notNull().default(""),
  source: text("source", { enum: ["save", "probe", "call"] }).notNull().default("probe"),
  outcome: text("outcome", { enum: ["ok", "not_logged_in", "unreachable", "timeout", "error"] }).notNull(),
  message: text("message").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// ===== Thư viện đề thi (đề thật của trường/tỉnh qua các năm) =====
// Mỗi đề thi giáo viên nhập từ file (ảnh/PDF/TeX, tách câu bằng đúng luồng
// "Nhập từ nguồn") kèm thông tin kỳ thi + trường + tỉnh + năm học. Đề mới
// nhập ở trạng thái "draft" (bản nháp chờ duyệt) — chỉ khi giáo viên duyệt
// (status = "published") đề mới hiện trong thư viện cho học sinh xem.
// Câu hỏi của đề CHỈ sống trong đề cho tới khi giáo viên bấm nút đưa từng
// câu vào ngân hàng đề; bank_question_id ghi lại câu ngân hàng đã tạo để
// nút hiện "đã thêm" và không tạo trùng.
export const libraryExams = sqliteTable("library_exams", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  // Loại kỳ thi: "GK1" | "HK1" | "GK2" | "HK2" | "Thi tốt nghiệp THPT"
  // hoặc tên khác giáo viên tự nhập — lưu nguyên văn để lọc theo đúng chữ.
  examType: text("exam_type").notNull(),
  // Tóm tắt chương/bài do Gemini xác định cho đề thiếu dữ liệu bài
  // (migration 0049, vd "C6 · B15") — thắng giá trị tính từ mã bài, thua
  // chính sách trống (đề thi thử tốt nghiệp / V-ACT vẫn không hiện dòng).
  lessonSummaryOverride: text("lesson_summary_override"),
  school: text("school").notNull(),
  province: text("province").notNull(),
  schoolYear: text("school_year").notNull(),
  status: text("status", { enum: ["draft", "published"] }).notNull().default("draft"),
  // Phân quyền 2 tầng: "private" (riêng tư dùng trong lớp/link thi) |
  // "pending_public" (giáo viên ngoài đề xuất lên Thư viện chung, chờ Admin duyệt) |
  // "public" (chỉ Admin/Owner duyệt mới hiển thị toàn hệ thống & Mặt tiền).
  visibility: text("visibility", { enum: ["public", "pending_public", "private"] }).notNull().default("private"),
  ownerApproved: integer("owner_approved").notNull().default(0),
  ownerId: integer("owner_id").notNull().default(0),
  // Mã chia sẻ đề cho giáo viên khác (xem generatedExams.shareCode).
  shareCode: text("share_code"),
  // Đề gốc mà bản sao này được fork từ đó — chỉ để hiện nhãn "Bản sao",
  // KHÔNG đặt khóa ngoại để bản sao sống tiếp khi đề gốc bị xóa.
  // forkedFromKind: "library" (đề thư viện) | "generated" (đề đã tạo).
  forkedFromExamId: integer("forked_from_exam_id"),
  forkedFromKind: text("forked_from_kind", { enum: ["library", "generated"] }),
  // Bộ nhớ đệm suy luận khối lớp, kỳ thi, độ khó & mã bài (migration 0066)
  // dùng cho tường lửa khối cứng và chuỗi dự đoán cấu trúc 3 bậc.
  inferredGrade: text("inferred_grade").notNull().default(""),
  inferredTerm: text("inferred_term").notNull().default(""),
  showcasePinned: integer("showcase_pinned").notNull().default(0),
  inferredDifficulty: real("inferred_difficulty"),
  coveredCodesJson: text("covered_codes_json").notNull().default("[]"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (table) => [
  uniqueIndex("library_exams_share_code_unique").on(table.shareCode).where(sql`${table.shareCode} IS NOT NULL`),
]);

export const libraryExamQuestions = sqliteTable("library_exam_questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  examId: integer("exam_id").notNull().references(() => libraryExams.id, { onDelete: "cascade" }),
  position: integer("position").notNull().default(0),
  questionType: text("question_type", { enum: ["multiple_choice", "true_false", "short_answer", "essay"] }).notNull(),
  level: integer("level").notNull().default(1),
  promptTex: text("prompt_tex").notNull(),
  optionsJson: text("options_json").notNull().default("[]"),
  answerTex: text("answer_tex").notNull().default(""),
  explanationTex: text("explanation_tex").notNull().default(""),
  notes: text("notes").notNull().default(""),
  // Mục chứa câu trong đề gốc (vd "PHẦN 2. TOÁN HỌC") — hiện cho học
  // sinh biết câu thuộc phần nào. Câu nhập trước migration này để trống.
  section: text("section").notNull().default(""),
  // Đề chung của nhóm câu (migration 0047) — như bank_questions.
  // sharedStemTex: nội dung sau dòng tiêu đề "Dựa vào… từ X đến Y",
  // không gồm dòng tiêu đề; rỗng = câu đứng một mình.
  sharedStemTex: text("shared_stem_tex").notNull().default(""),
  // Câu ngân hàng đã được tạo từ câu này (nút "Đưa vào ngân hàng đề").
  // Xóa câu ngân hàng thì liên kết tự mất nhưng câu trong đề vẫn còn.
  bankQuestionId: integer("bank_question_id").references(() => bankQuestions.id, { onDelete: "set null" }),
});

export const taskAssignments = sqliteTable("task_assignments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  taskId: integer("task_id").notNull().references(() => learningTasks.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["pending", "completed"] }).notNull().default("pending"),
  completedAt: integer("completed_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// ===== Link chia sẻ đề thi trực tuyến =====
// Giáo viên tạo một link công khai cho một đề đã sinh; học sinh mở link,
// đăng nhập bằng email + OTP rồi làm bài có đồng hồ đếm ngược (deadline),
// tự lưu đáp án, giám sát chuyển tab và xem kết quả theo chế độ hiển thị
// của link. Mọi học sinh đã đăng nhập đều bình đẳng — KHÔNG có cột cấp
// học sinh, không phân quyền theo gói.
export const examShareLinks = sqliteTable("exam_share_links", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // Đề đã tạo (generated_exams) hoặc đề trong thư viện (library_exams) —
  // đúng một trong hai được đặt (CHECK bên dưới). Đề thư viện không có
  // thời gian riêng trong bảng đề nên link mang durationMinutes của nó.
  examId: integer("exam_id").references(() => generatedExams.id, { onDelete: "cascade" }),
  libraryExamId: integer("library_exam_id").references(() => libraryExams.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  shuffleQuestions: integer("shuffle_questions", { mode: "boolean" }).notNull().default(true),
  shuffleOptions: integer("shuffle_options", { mode: "boolean" }).notNull().default(true),
  monitorTabSwitch: integer("monitor_tab_switch", { mode: "boolean" }).notNull().default(true),
  maxTabSwitches: integer("max_tab_switches"),
  openAt: integer("open_at", { mode: "timestamp_ms" }),
  closeAt: integer("close_at", { mode: "timestamp_ms" }),
  // Thời gian làm bài (phút) riêng cho link đề thư viện — link đề đã tạo
  // vẫn dùng thời gian của đề (generatedExams.durationMinutes).
  durationMinutes: integer("duration_minutes"),
  // Chỉ lưu băm SHA-256 của mật khẩu (cùng helper sha256Hex của actions),
  // không bao giờ lưu mật khẩu gốc.
  passwordHash: text("password_hash"),
  resultVisibility: text("result_visibility", { enum: ["immediate", "after_close", "never"] }).notNull().default("immediate"),
  showAnswers: integer("show_answers", { mode: "boolean" }).notNull().default(true),
  hideWrongAnswers: integer("hide_wrong_answers", { mode: "boolean" }).notNull().default(false),
  // Ai được vào làm bài qua link: "open" = ai cũng được (nhập họ tên + lớp,
  // không cần đăng nhập) — mặc định; "registered" = chỉ học sinh đã đăng
  // ký email mới vào được (đăng nhập email + OTP như trước).
  accessMode: text("access_mode", { enum: ["open", "registered"] }).notNull().default("open"),
  // Cổng khảo công thức 90 giây trước giờ làm đề: "off" = tắt,
  // "recommended" = gợi ý (mặc định), "required" = bắt buộc hoàn thành trước khi bấm bắt đầu.
  formulaGateMode: text("formula_gate_mode", { enum: ["off", "recommended", "required"] }).notNull().default("recommended"),
  // Đánh dấu link tự luyện từ Thư viện đề (true) so với link giáo viên tự tạo (false).
  // Mọi link giáo viên tạo (isSelfService = false) không bao giờ bị chặn hay trừ hạn mức Học sinh Plus.
  isSelfService: integer("is_self_service", { mode: "boolean" }).notNull().default(false),
  maxUses: integer("max_uses"),
  usedCount: integer("used_count").notNull().default(0),
  ownerId: integer("owner_id").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (table) => [
  check("exam_share_links_one_exam", sql`(${table.examId} IS NOT NULL) + (${table.libraryExamId} IS NOT NULL) = 1`),
]);

// Một lượt làm bài qua link chia sẻ. Thứ tự câu hỏi và thứ tự phương án
// được xáo RIÊNG cho từng lượt và lưu lại để làm tiếp / chấm đúng thứ tự
// đã hiển thị. resultVisibility/showAnswers/hideWrongAnswers là bản chụp
// của link lúc bắt đầu làm — sửa link sau đó không đổi kết quả của lượt
// đã bắt đầu.
export const examAttempts = sqliteTable("exam_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  linkId: integer("link_id").notNull().references(() => examShareLinks.id, { onDelete: "cascade" }),
  // Học sinh đã đăng ký thì có studentId; khách vãng lai (link "open")
  // thì studentId NULL và lưu họ tên + lớp vào guestName/guestClass —
  // KHÔNG tự tạo hồ sơ học sinh cho khách.
  studentId: integer("student_id").references(() => students.id, { onDelete: "cascade" }),
  guestName: text("guest_name"),
  guestClass: text("guest_class"),
  // Băm SHA-256 của mã khách (guest token) để nhận lại lượt làm bài đang
  // dở khi khách tải lại trang — khách không có phiên đăng nhập.
  guestTokenHash: text("guest_token_hash"),
  questionOrderJson: text("question_order_json").notNull(),
  optionOrderJson: text("option_order_json").notNull(),
  startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
  deadlineAt: integer("deadline_at", { mode: "timestamp_ms" }).notNull(),
  submittedAt: integer("submitted_at", { mode: "timestamp_ms" }),
  tabSwitchCount: integer("tab_switch_count").notNull().default(0),
  status: text("status", { enum: ["in_progress", "submitted", "auto_submitted"] }).notNull().default("in_progress"),
  scoreHundredths: integer("score_hundredths"),
  totalHundredths: integer("total_hundredths"),
  resultsJson: text("results_json"),
  resultVisibility: text("result_visibility", { enum: ["immediate", "after_close", "never"] }).notNull().default("immediate"),
  showAnswers: integer("show_answers", { mode: "boolean" }).notNull().default(true),
  hideWrongAnswers: integer("hide_wrong_answers", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Đáp án đã lưu của từng câu trong một lượt làm bài (tự lưu). Quy ước
// selectedValue theo đúng submitGeneratedExam: trắc nghiệm = chỉ số
// phương án ĐANG HIỂN THỊ ("0"–"3"); Đúng/Sai = 4 lựa chọn theo thứ tự
// hiển thị, nối bằng dấu phẩy (ví dụ "Đ,S,Đ,Đ"); trả lời ngắn/tự luận =
// văn bản học sinh nhập.
export const examAttemptAnswers = sqliteTable("exam_attempt_answers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  attemptId: integer("attempt_id").notNull().references(() => examAttempts.id, { onDelete: "cascade" }),
  // Câu của đề đã tạo (bank_questions) hoặc câu của đề thư viện
  // (library_exam_questions) — đúng một trong hai được đặt (CHECK).
  bankQuestionId: integer("bank_question_id").references(() => bankQuestions.id, { onDelete: "cascade" }),
  libraryQuestionId: integer("library_question_id").references(() => libraryExamQuestions.id, { onDelete: "cascade" }),
  selectedValue: text("selected_value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (table) => [
  check("exam_attempt_answers_one_question", sql`(${table.bankQuestionId} IS NOT NULL) + (${table.libraryQuestionId} IS NOT NULL) = 1`),
  // Mỗi lượt làm bài chỉ lưu một đáp án cho mỗi câu — index từng phần vì
  // cột còn lại là NULL (SQLite coi NULL là khác nhau trong unique index).
  uniqueIndex("exam_attempt_answers_attempt_question_unique").on(table.attemptId, table.bankQuestionId).where(sql`${table.bankQuestionId} IS NOT NULL`),
  uniqueIndex("exam_attempt_answers_attempt_library_question_unique").on(table.attemptId, table.libraryQuestionId).where(sql`${table.libraryQuestionId} IS NOT NULL`),
]);

// ===== Đa giáo viên — Giai đoạn 1 (miễn phí hoàn toàn, không giới hạn) =====
// Giáo viên ngoài đăng ký dùng app miễn phí, không giới hạn số lớp / học
// sinh / đề / câu hỏi / phiên giao bài / dung lượng. Tài khoản chủ sở hữu
// (Alpha) KHÔNG nằm trong bảng này: chủ app là giáo viên số 0
// (owner_id = 0 trên mọi hàng dữ liệu) — dữ liệu cũ mặc định thuộc về 0.
// status: pending = tự đăng ký nhưng chưa xác thực email bằng mã 6 số
// (hoặc bị admin từ chối, có reject_reason) — chưa dùng được dịch vụ;
// approved = đã xác thực email, dùng dịch vụ cơ bản; suspended = admin
// khóa, không đăng nhập được. Không có bảng gói/limits.
export const teachers = sqliteTable("teachers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull().default(""),
  subject: text("subject").notNull().default(""),
  province: text("province").notNull().default(""),
  school: text("school").notNull().default(""),
  status: text("status", { enum: ["pending", "approved", "suspended"] }).notNull().default("pending"),
  rejectReason: text("reject_reason").notNull().default(""),
  // Mật khẩu đăng nhập (migration 0048, Alpha 08/12): chỉ lưu BĂM bcrypt,
  // KHÔNG BAO GIỜ lưu chữ thường. NULL = chưa đặt mật khẩu (tài khoản cũ).
  passwordHash: text("password_hash"),
  // Giao diện sáng/tối riêng của giáo viên (migration 0056), mặc định sáng.
  themeMode: text("theme_mode", { enum: ["light", "dark"] }).notNull().default("light"),
  sessionEpoch: integer("session_epoch").notNull().default(1),
  canManageClasses: integer("can_manage_classes", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Chống dò mật khẩu (migration 0048): sai mật khẩu 5 lần liên tiếp cho
// một email thì chặn đăng nhập bằng mật khẩu của email đó 15 phút (chỉ
// chặn đường mật khẩu, vẫn đăng nhập được bằng mã email). Lưu DB để khóa
// còn hiệu lực qua cả lần khởi động lại server.
export const passwordLoginFailures = sqliteTable("password_login_failures", {
  email: text("email").notNull(),
  audience: text("audience", { enum: ["teacher", "student"] }).notNull(),
  failures: integer("failures").notNull().default(0),
  lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
}, (table) => [
  primaryKey({ columns: [table.email, table.audience] }),
]);

// Mã đăng nhập một lần gửi qua email cho giáo viên — cùng quy tắc với
// student_login_codes (mã 6 số, hiệu lực 20 phút, tối đa 5 lần thử, lưu
// cả mã băm để chấm và bản rõ để hỗ trợ khi email chậm). Đăng ký giáo
// viên dùng chung bảng này để xác thực email trước khi tạo tài khoản:
// teacher_id trỏ tới giáo viên đã tạo (luồng đăng ký tạo giáo viên ở
// trạng thái pending trước, rồi gửi mã xác thực).
export const teacherLoginCodes = sqliteTable("teacher_login_codes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  teacherId: integer("teacher_id").notNull().references(() => teachers.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  codePlain: text("code_plain").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  usedAt: integer("used_at", { mode: "timestamp_ms" }),
  sentAt: integer("sent_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Phiên đăng nhập của giáo viên sau khi nhập đúng mã email — tách khỏi
// phiên học sinh (student_sessions) và khỏi cookie owner. Chỉ lưu băm
// của token; token gốc chỉ trả về một lần cho trình duyệt của giáo viên.
export const teacherSessions = sqliteTable("teacher_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  teacherId: integer("teacher_id").notNull().references(() => teachers.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  sessionEpoch: integer("session_epoch").notNull().default(1),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Ghi danh vào lớp (khóa học): học sinh xin vào bằng mã lớp (pending)
// rồi giáo viên duyệt (approved), hoặc giáo viên thêm tay bằng email
// (approved ngay + gửi link mời). Một học sinh chỉ có một dòng cho một
// lớp. Khác với course_enrollments (mở khóa bằng mã kích hoạt mua khóa):
// đây là danh sách lớp học của giáo viên.
export const classMemberships = sqliteTable("class_memberships", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["pending", "approved"] }).notNull().default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Nội dung mặt tiền do admin tự sửa (migration 0055, giai đoạn 1):
// mỗi khối một hàng theo key (heroTitle, heroIntro, courseInfo,
// introInfo, contactEmail, contactPhone, businessInfo, footerNote),
// bật/tắt hiện-ẩn độc lập. Chưa có hàng thì action trả giá trị mặc
// định — không cần seed. businessInfo để trống chờ chủ web điền số
// đăng ký kinh doanh / thông báo Bộ Công Thương thật (không bịa số).
export const siteContent = sqliteTable("site_content", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
  visible: integer("visible", { mode: "boolean" }).notNull().default(true),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Tin tức thi cử trên mặt tiền (migration 0055): AI chỉ soạn NHÁP
// (status pending), admin duyệt mới chuyển approved + đóng dấu
// publishedAt. source/sourceUrl ghi rõ nguồn; không đăng tin chưa
// kiểm chứng.
export const siteNews = sqliteTable("site_news", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  source: text("source").notNull().default(""),
  sourceUrl: text("source_url").notNull().default(""),
  status: text("status", { enum: ["pending", "approved"] }).notNull().default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  publishedAt: integer("published_at", { mode: "timestamp_ms" }),
});

// ===== Hệ học tập thích ứng (migration 0058) =====
// Cây kiến thức: mỗi nút một mã duy nhất (vd "12.1.3"), cha-con qua
// parentId, formulaSummaryTex là tóm tắt công thức hiện cho học sinh
// khi làm sai thật (không hiện khi đoán nhanh). grade/chapter là chữ
// tự do khớp quy ước bank_questions.grade / students.grade.
export const knowledgeNodes = sqliteTable("knowledge_nodes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  title: text("title").notNull(),
  grade: text("grade").notNull().default(""),
  chapter: text("chapter").notNull().default(""),
  formulaSummaryTex: text("formula_summary_tex").notNull().default(""),
  parentId: integer("parent_id").references((): any => knowledgeNodes.id, { onDelete: "set null" }),
  position: integer("position").notNull().default(0),
});

// Cạnh tiên quyết: muốn học nodeId thì nên vững prerequisiteNodeId trước;
// weight là độ mạnh của quan hệ (dùng khi xếp ưu tiên ôn).
export const knowledgePrerequisites = sqliteTable("knowledge_prerequisites", {
  nodeId: integer("node_id").notNull().references(() => knowledgeNodes.id, { onDelete: "cascade" }),
  prerequisiteNodeId: integer("prerequisite_node_id").notNull().references(() => knowledgeNodes.id, { onDelete: "cascade" }),
  weight: real("weight").notNull().default(1),
}, (table) => [
  primaryKey({ columns: [table.nodeId, table.prerequisiteNodeId] }),
]);

// Siêu dữ liệu thích ứng của một câu hỏi — khóa đa hình
// (questionSource, questionId): bank = bank_questions, library =
// library_exam_questions, lesson = questions. Sinh một lần rồi cache
// (adaptiveGenerateDistractors), không gọi AI lại cho cùng một câu.
// irtA/irtB/irtC để NULL cho tới khi đủ dữ liệu hiệu chuẩn IRT
// (>= 200 lượt/câu); healthStatus do adaptiveItemHealthRun gắn cờ.
export const questionAdaptiveMeta = sqliteTable("question_adaptive_meta", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  questionSource: text("question_source", { enum: ["bank", "library", "lesson"] }).notNull(),
  questionId: integer("question_id").notNull(),
  knowledgeCodesJson: text("knowledge_codes_json").notNull().default("[]"),
  difficultyLevel: integer("difficulty_level").notNull().default(2),
  irtA: real("irt_a"),
  irtB: real("irt_b"),
  irtC: real("irt_c"),
  distractorReasonsJson: text("distractor_reasons_json").notNull().default("[]"),
  // Tóm tắt công thức riêng của câu (migration 0060), AI tầng 2 điền
  // khi trống; rỗng thì phía hiển thị dùng formula của nút kiến thức.
  formulaSummaryTex: text("formula_summary_tex").notNull().default(""),
  expectedTimeMs: integer("expected_time_ms").notNull().default(60000),
  healthStatus: text("health_status", { enum: ["ok", "flagged", "disabled"] }).notNull().default("ok"),
  healthReason: text("health_reason").notNull().default(""),
}, (table) => [
  uniqueIndex("question_adaptive_meta_source_question_unique").on(table.questionSource, table.questionId),
]);

// Nhật ký từng lượt làm một câu — nguồn sự thật cho BKT/IRT/item-health
// và xuất dữ liệu ẩn danh. questionId = 0 là mốc "câu trên giấy quét
// chưa khớp ngân hàng" (sourceType paper_scan). isRapidGuess: trả lời
// nhanh bất thường (xem adaptive/rte.ts) — lượt đó không cộng mastery.
export const studentAttemptEvents = sqliteTable("student_attempt_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  sourceType: text("source_type", { enum: ["quiz", "exam", "adaptive_drill", "paper_scan"] }).notNull(),
  questionSource: text("question_source", { enum: ["bank", "library", "lesson"] }).notNull(),
  questionId: integer("question_id").notNull(),
  knowledgeCode: text("knowledge_code").notNull().default(""),
  selectedOption: text("selected_option"),
  isCorrect: integer("is_correct", { mode: "boolean" }).notNull().default(false),
  timeSpentMs: integer("time_spent_ms").notNull().default(0),
  answerChanges: integer("answer_changes").notNull().default(0),
  hintsUsed: integer("hints_used").notNull().default(0),
  isRapidGuess: integer("is_rapid_guess", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Trạng thái BKT + quên lãng của một học sinh ở một mã kiến thức.
// pMastery là xác suất đã vững SAU lượt luyện gần nhất (chưa trừ quên);
// pEffective lúc đọc mới tính suy giảm theo halfLifeDays kể từ
// lastPracticedAt (adaptive/forgetting.ts) — không ghi đè pMastery
// chỉ vì thời gian trôi.
export const studentSkillMastery = sqliteTable("student_skill_mastery", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  knowledgeCode: text("knowledge_code").notNull(),
  pMastery: real("p_mastery").notNull().default(0.1),
  pInit: real("p_init").notNull().default(0.1),
  pTransit: real("p_transit").notNull().default(0.15),
  pSlip: real("p_slip").notNull().default(0.1),
  pGuess: real("p_guess").notNull().default(0.2),
  halfLifeDays: real("half_life_days").notNull().default(7),
  lastPracticedAt: integer("last_practiced_at", { mode: "timestamp_ms" }),
  streakCorrect: integer("streak_correct").notNull().default(0),
  streakWrong: integer("streak_wrong").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (table) => [
  uniqueIndex("student_skill_mastery_student_code_unique").on(table.studentId, table.knowledgeCode),
]);

// Phiên hỏi ngược Socratic cho một câu học sinh làm sai: messagesJson
// là [{role:"student"|"tutor", text, at}], tối đa 4 lượt tutor
// (adaptive/socratic.ts), resolved khi học sinh tự sửa được.
export const socraticSessions = sqliteTable("socratic_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  questionSource: text("question_source", { enum: ["bank", "library", "lesson"] }).notNull(),
  questionId: integer("question_id").notNull(),
  selectedOption: text("selected_option"),
  messagesJson: text("messages_json").notNull().default("[]"),
  resolved: integer("resolved", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// ===== Thẻ Công Thức Thông Minh 3 Tầng & Quên lãng Ebbinghaus =====
// Lưu bộ 79+ thẻ công thức (core | fast_trick | param_m) đồng bộ từ
// server/src/adaptive/formulaSeedData.ts theo slug idempotent.
export const formulaCards = sqliteTable("formula_cards", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  knowledgeCode: text("knowledge_code").notNull(),
  grade: text("grade").notNull(),
  tier: text("tier", { enum: ["core", "fast_trick", "param_m"] }).notNull(),
  sourceBook: text("source_book", { enum: ["LD", "TTY", "BOTH"] }).notNull(),
  title: text("title").notNull(),
  formulaTex: text("formula_tex").notNull(),
  tipTex: text("tip_tex").notNull(),
  quizPromptTex: text("quiz_prompt_tex").notNull(),
  quizOptionsJson: text("quiz_options_json").notNull(),
  correctIndex: integer("correct_index").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Trạng thái ghi nhớ từng thẻ công thức của mỗi học sinh theo đường cong quên Ebbinghaus.
export const studentFormulaMastery = sqliteTable("student_formula_mastery", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  cardSlug: text("card_slug").notNull(),
  pMastery: real("p_mastery").notNull().default(0.2),
  halfLifeDays: real("half_life_days").notNull().default(7),
  lastPracticedAt: integer("last_practiced_at", { mode: "timestamp_ms" }),
  streakCorrect: integer("streak_correct").notNull().default(0),
  streakWrong: integer("streak_wrong").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (table) => [
  uniqueIndex("student_formula_mastery_student_slug_unique").on(table.studentId, table.cardSlug),
]);

// Phiên Trợ giảng Hỏi sâu bước chưa hiểu cho câu khó (Mức 3–4) và Video bài giải.
export const stepTutorSessions = sqliteTable("step_tutor_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  targetKind: text("target_kind", { enum: ["bank", "library", "lesson", "video"] }).notNull(),
  targetId: integer("target_id").notNull(),
  videoTimestampSec: integer("video_timestamp_sec"),
  focusedStepTex: text("focused_step_tex").notNull().default(""),
  messagesJson: text("messages_json").notNull().default("[]"),
  understood: integer("understood").notNull().default(0),
  offTopicStrikes: integer("off_topic_strikes").notNull().default(0),
  lockedUntil: integer("locked_until"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// Khung cấu trúc đề thi do học sinh chụp tờ đề cương / dán tin nhắn giáo viên dặn (migration 0066).
export const studentExamBlueprints = sqliteTable("student_exam_blueprints", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  schoolName: text("school_name").notNull().default(""),
  grade: text("grade").notNull(),
  examKind: text("exam_kind").notNull(),
  examDate: text("exam_date").notNull().default(""),
  durationMinutes: integer("duration_minutes").notNull().default(60),
  knowledgeCodesJson: text("knowledge_codes_json").notNull().default("[]"),
  mcCount: integer("mc_count").notNull().default(12),
  tfCount: integer("tf_count").notNull().default(2),
  saCount: integer("sa_count").notNull().default(4),
  essayCount: integer("essay_count").notNull().default(0),
  essayNote: text("essay_note").notNull().default(""),
  confirmCount: integer("confirm_count").notNull().default(1),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

// Gói chia sẻ gộp nhiều đề cho giáo viên (migration 0067, mã dạng GOI-XXXXXX).
export const examShareBundles = sqliteTable("exam_share_bundles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  ownerTeacherId: integer("owner_teacher_id").notNull().default(0),
  title: text("title").notNull().default(""),
  examIdsJson: text("exam_ids_json").notNull().default("[]"),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at"),
});

// Hộp thư nhận đề chia sẻ trực tiếp qua Email giáo viên (migration 0067).
export const examDirectShares = sqliteTable("exam_direct_shares", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bundleId: integer("bundle_id").notNull().references(() => examShareBundles.id, { onDelete: "cascade" }),
  senderTeacherId: integer("sender_teacher_id").notNull().default(0),
  recipientEmail: text("recipient_email").notNull(),
  status: text("status", { enum: ["pending", "claimed", "dismissed"] }).notNull().default("pending"),
  createdAt: integer("created_at").notNull(),
});

// Hội thoại "Hỏi liền" (Gia sư Toán AI đa phương thức của học sinh — migration 0068).
export const studentQuickAskThreads = sqliteTable("student_quick_ask_threads", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  title: text("title").notNull().default(""),
  contextKind: text("context_kind", { enum: ["general", "bank", "library", "lesson"] }).notNull().default("general"),
  contextId: integer("context_id"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const studentQuickAskMessages = sqliteTable("student_quick_ask_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  threadId: integer("thread_id").notNull().references(() => studentQuickAskThreads.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull(),
  role: text("role", { enum: ["student", "tutor"] }).notNull(),
  textContent: text("text_content").notNull().default(""),
  imageUrl: text("image_url"),
  hasAudio: integer("has_audio").notNull().default(0),
  audioDurationSec: integer("audio_duration_sec"),
  formulaSummaryTex: text("formula_summary_tex").notNull().default(""),
  isMathTopic: integer("is_math_topic").notNull().default(1),
  multiProblemNoted: integer("multi_problem_noted").notNull().default(0),
  harvestedBankId: integer("harvested_bank_id"),
  createdAt: integer("created_at").notNull(),
});

// Cấu hình Chế độ Thương mại & Tuân thủ Pháp lý Bộ Công Thương (migration 0069, 1 dòng id = 1).
export const siteComplianceSettings = sqliteTable("site_compliance_settings", {
  id: integer("id").primaryKey(),
  commerceMode: text("commerce_mode", { enum: ["live", "review", "hidden"] }).notNull().default("review"),
  enableStudentPlusSales: integer("enable_student_plus_sales").notNull().default(1),
  enableTeacherPlanSales: integer("enable_teacher_plan_sales").notNull().default(1),
  enableCourseSales: integer("enable_course_sales").notNull().default(1),
  entityType: text("entity_type").notNull().default("Hộ kinh doanh"),
  legalName: text("legal_name").notNull().default("HỘ KINH DOANH HỌC GÌ HỌC ĐI"),
  registrationNumber: text("registration_number").notNull().default(""),
  taxCode: text("tax_code").notNull().default(""),
  issueDate: text("issue_date").notNull().default(""),
  issuedBy: text("issued_by").notNull().default(""),
  registeredAddress: text("registered_address").notNull().default(""),
  representativeName: text("representative_name").notNull().default(""),
  representativeTitle: text("representative_title").notNull().default("Chủ hộ kinh doanh"),
  contactPhone: text("contact_phone").notNull().default(""),
  contactEmail: text("contact_email").notNull().default(""),
  hostingDisclosure: text("hosting_disclosure")
    .notNull()
    .default("Máy chủ tự quản lý kết nối qua hạ tầng Cloudflare"),
  bankBin: text("bank_bin").notNull().default(""),
  bankName: text("bank_name").notNull().default(""),
  bankBranch: text("bank_branch").notNull().default(""),
  bankAccountNumber: text("bank_account_number").notNull().default(""),
  bankAccountHolder: text("bank_account_holder").notNull().default(""),
  bctVerified: integer("bct_verified").notNull().default(0),
  bctProfileUrl: text("bct_profile_url").notNull().default(""),
  bctCustomHtml: text("bct_custom_html").notNull().default(""),
  enableCasioEmulator: integer("enable_casio_emulator").notNull().default(1),
  forceCasioInReview: integer("force_casio_in_review").notNull().default(0),
  updatedAt: integer("updated_at").notNull().default(0),
});

// Bài tập nền bấm máy Casio SGK hợp nhất (0072 origin + 0073 KNTT):
// một bảng casio_skills chứa cả trường origin (code/topic/badge/prompt_tex/
// show_on_storefront) lẫn KNTT (skill_code/grade/disclaimer/video_url/
// storefront_featured) + calculators_json cho V2 song ánh 580/880/Vinacal.
// Hai cặp cột gương code<->skill_code, show_on_storefront<->storefront_featured
// được đồng bộ trong casioSkillsService/actions, không trùng bảng/route.
export const casioSkills = sqliteTable("casio_skills", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().default("").unique(),
  skillCode: text("skill_code").notNull().default("").unique(),
  slug: text("slug").notNull().default(""),
  topic: text("topic").notNull().default(""),
  badge: text("badge").notNull().default(""),
  title: text("title").notNull(),
  grade: integer("grade").notNull().default(0),
  chapterNumber: integer("chapter_number"),
  chapterTitle: text("chapter_title").notNull().default(""),
  lessonTitle: text("lesson_title").notNull().default(""),
  accessTier: text("access_tier", { enum: ["storefront", "free_member", "plus"] }).notNull().default("free_member"),
  showcaseModel: text("showcase_model", { enum: ["580", "880"] }).notNull().default("580"),
  certaintyLevel: text("certainty_level", { enum: ["exact", "heuristic_warning"] }).notNull().default("exact"),
  disclaimerShort: text("disclaimer_short").notNull().default(""),
  disclaimerTex: text("disclaimer_tex").notNull().default(""),
  anchorQuestionId: integer("anchor_question_id"),
  promptTex: text("prompt_tex").notNull().default(""),
  steps580Tex: text("steps_580_tex").notNull().default(""),
  steps880Tex: text("steps_880_tex").notNull().default(""),
  steps580TexKntt: text("steps580_tex").notNull().default(""),
  steps880TexKntt: text("steps880_tex").notNull().default(""),
  keys580Json: text("keys_580_json").notNull().default("[]"),
  keys880Json: text("keys_880_json").notNull().default("[]"),
  keys580JsonKntt: text("keys580_json").notNull().default("[]"),
  keys880JsonKntt: text("keys880_json").notNull().default("[]"),
  expectedTex: text("expected_tex").notNull().default(""),
  tipTex: text("tip_tex").notNull().default(""),
  videoId: integer("video_id"),
  videoUrl: text("video_url").notNull().default(""),
  driveFileId: text("drive_file_id").notNull().default(""),
  driveViewUrl: text("drive_view_url").notNull().default(""),
  durationSec: real("duration_sec").notNull().default(0),
  sampleQuestionExternalCode: text("sample_question_external_code").notNull().default(""),
  sampleBankQuestionId: integer("sample_bank_question_id").references(() => bankQuestions.id, { onDelete: "set null" }),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  showOnStorefront: integer("show_on_storefront").notNull().default(0),
  storefrontFeatured: integer("storefront_featured", { mode: "boolean" }).notNull().default(false),
  calculatorsJson: text("calculators_json").notNull().default("{}"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdByTeacherId: integer("created_by_teacher_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (table) => [
  index("casio_skills_storefront_idx").on(table.showOnStorefront, table.sortOrder),
]);

// Hệ thống Báo lỗi & Góp ý của học sinh (migration 0075).
export const studentFeedbackReports = sqliteTable("student_feedback_reports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  category: text("category", {
    enum: ["wrong_answer", "tex_display", "video_issue", "feature_idea", "other"],
  }).notNull().default("other"),
  targetKind: text("target_kind", {
    enum: ["bank_question", "library_question", "casio_skill", "solution_video", "app"],
  }).notNull().default("app"),
  targetId: integer("target_id"),
  pageUrl: text("page_url").notNull().default(""),
  message: text("message").notNull(),
  status: text("status", { enum: ["open", "reviewing", "resolved"] }).notNull().default("open"),
  adminNote: text("admin_note").notNull().default(""),
  createdAt: integer("created_at").notNull(),
  resolvedAt: integer("resolved_at"),
}, (table) => [
  index("student_feedback_status_idx").on(table.status, table.createdAt),
  index("student_feedback_student_idx").on(table.studentId, table.createdAt),
]);

// Lịch thi riêng theo từng trường do Admin cấu hình động (migration 0075).
// Không hardcode tên trường cụ thể vào giao diện học sinh — chỉ gợi ý khi school_name khớp.
export const schoolExamSchedules = sqliteTable("school_exam_schedules", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  schoolName: text("school_name").notNull(),
  schoolKey: text("school_key").notNull(),
  grade: text("grade", { enum: ["all", "10", "11", "12"] }).notNull().default("all"),
  examKind: text("exam_kind", { enum: ["GK1", "HK1", "GK2", "HK2"] }).notNull(),
  examDate: text("exam_date").notNull(),
  note: text("note").notNull().default(""),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [
  index("school_exam_schedules_key_idx").on(table.schoolKey, table.examKind),
]);

// Bình luận & Hỏi đáp dưới video (migration 0076 — hỗ trợ cả casio_skill & solution_video).
export const videoComments = sqliteTable("video_comments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  targetKind: text("target_kind", { enum: ["casio_skill", "solution_video"] }).notNull(),
  targetId: integer("target_id").notNull(),
  authorRole: text("author_role", { enum: ["student", "teacher", "admin"] }).notNull().default("student"),
  authorId: integer("author_id").notNull().default(0),
  authorName: text("author_name").notNull(),
  content: text("content").notNull(),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  index("video_comments_target_idx").on(table.targetKind, table.targetId, table.createdAt),
  index("video_comments_recent_idx").on(table.createdAt),
]);

// Đánh dấu Thả tim / Lưu xem lại / Đã xem thống nhất cho Feed Video (migration 0076).
export const studentFeedVideoMarks = sqliteTable("student_feed_video_marks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  targetKind: text("target_kind", { enum: ["casio_skill", "solution_video", "course_lesson"] }).notNull(),
  targetId: integer("target_id").notNull(),
  liked: integer("liked", { mode: "boolean" }).notNull().default(false),
  saved: integer("saved", { mode: "boolean" }).notNull().default(false),
  watchedAt: integer("watched_at"),
  updatedAt: integer("updated_at").notNull(),
}, (table) => [
  uniqueIndex("student_feed_video_marks_unique").on(table.studentId, table.targetKind, table.targetId),
  index("student_feed_video_marks_target_idx").on(table.targetKind, table.targetId, table.liked),
]);

// Cache câu hỏi biến thể do AI sinh & kiểm chứng đáp án (migration 0077).
export const aiSimilarQuestionVariants = sqliteTable("ai_similar_question_variants", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sourceKind: text("source_kind", { enum: ["bank", "library", "lesson"] }).notNull().default("bank"),
  sourceQuestionId: integer("source_question_id").notNull(),
  grade: text("grade").notNull().default(""),
  lesson: text("lesson").notNull().default(""),
  questionType: text("question_type").notNull().default("multiple_choice"),
  level: integer("level").notNull().default(2),
  promptTex: text("prompt_tex").notNull(),
  optionsJson: text("options_json").notNull().default("[]"),
  answerTex: text("answer_tex").notNull().default(""),
  explanationTex: text("explanation_tex").notNull().default(""),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  index("ai_similar_variants_source_idx").on(table.sourceKind, table.sourceQuestionId),
]);

// Mã giảm giá (Voucher) & Tiếp thị liên kết Đại sứ Giáo viên (migration 0078).
export const promoCodes = sqliteTable("promo_codes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  label: text("label").notNull().default(""),
  discountKind: text("discount_kind", { enum: ["percent", "fixed_vnd"] }).notNull().default("percent"),
  discountValue: integer("discount_value").notNull(),
  maxDiscountVnd: integer("max_discount_vnd"),
  minOrderVnd: integer("min_order_vnd").notNull().default(0),
  applicableScopes: text("applicable_scopes", { enum: ["all", "student_plus", "course", "shuffle"] }).notNull().default("all"),
  applicableTiersJson: text("applicable_tiers_json").notNull().default("[]"),
  maxUses: integer("max_uses"),
  maxUsesPerEmail: integer("max_uses_per_email").notNull().default(1),
  usedCount: integer("used_count").notNull().default(0),
  affiliateTeacherId: integer("affiliate_teacher_id"),
  rewardTeacherCredits: integer("reward_teacher_credits").notNull().default(0),
  rewardCommissionPercent: integer("reward_commission_percent").notNull().default(0),
  startsAt: integer("starts_at"),
  expiresAt: integer("expires_at"),
  enabled: integer("enabled").notNull().default(1),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const promoRedemptions = sqliteTable("promo_redemptions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  promoCodeId: integer("promo_code_id").notNull(),
  code: text("code").notNull(),
  orderKind: text("order_kind", { enum: ["student_plus", "course", "shuffle"] }).notNull(),
  orderCode: text("order_code").notNull().unique(),
  buyerEmail: text("buyer_email").notNull().default(""),
  originalAmountVnd: integer("original_amount_vnd").notNull(),
  discountAmountVnd: integer("discount_amount_vnd").notNull(),
  finalAmountVnd: integer("final_amount_vnd").notNull(),
  affiliateTeacherId: integer("affiliate_teacher_id"),
  rewardedCredits: integer("rewarded_credits").notNull().default(0),
  commissionVnd: integer("commission_vnd").notNull().default(0),
  paidAt: integer("paid_at").notNull(),
}, (table) => [
  index("promo_redemptions_code_email_idx").on(table.promoCodeId, table.buyerEmail),
  index("promo_redemptions_affiliate_idx").on(table.affiliateTeacherId, table.paidAt),
]);

// ===== Hợp đồng Thi công Kỹ thuật Toàn diện v9.9 (Migrations 0080..0083) =====
export const securityAuditEvents = sqliteTable("security_audit_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  seqNo: integer("seq_no").notNull().unique(),
  occurredAtMs: integer("occurred_at_ms").notNull(),
  actorKey: text("actor_key").notNull(),
  actionName: text("action_name").notNull(),
  resourceRef: text("resource_ref").notNull(),
  decision: text("decision").notNull(),
  reasonOrTicket: text("reason_or_ticket").notNull().default(""),
  prevHash: text("prev_hash").notNull(),
  eventHash: text("event_hash").notNull(),
});

export const studentEntitlements = sqliteTable("student_entitlements", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  scopeId: text("scope_id").notNull(),
  sourceKind: text("source_kind").notNull(),
  sourceRefId: text("source_ref_id").notNull(),
  bundleOrderId: text("bundle_order_id"),
  aiTier: text("ai_tier").notNull().default("free"),
  status: text("status", { enum: ["active", "on_leave", "expired", "revoked"] }).notNull().default("active"),
  startsAtMs: integer("starts_at_ms").notNull(),
  expiresAtMs: integer("expires_at_ms").notNull(),
  paidAmountVnd: integer("paid_amount_vnd").notNull().default(0),
  pauseCount: integer("pause_count").notNull().default(0),
  maxPauses: integer("max_pauses").notNull().default(0),
  freezeUsedMs: integer("freeze_used_ms").notNull().default(0),
  maxFreezeMs: integer("max_freeze_ms").notNull().default(0),
  pausedAtMs: integer("paused_at_ms"),
  frozenRemainingMs: integer("frozen_remaining_ms"),
  autoResumeAtMs: integer("auto_resume_at_ms"),
  hideSensitiveLabel: integer("hide_sensitive_label", { mode: "boolean" }).notNull().default(false),
  reviewAtMs: integer("review_at_ms"),
  rowVer: integer("row_ver").notNull().default(1),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const studentDailyUsageV99 = sqliteTable("student_daily_usage_v99", {
  studentId: integer("student_id").notNull().references(() => students.id, { onDelete: "cascade" }),
  dateVn: text("date_vn").notNull(),
  aiTurnsUsed: integer("ai_turns_used").notNull().default(0),
  quickAskUsed: integer("quick_ask_used").notNull().default(0),
  deepQuestionsJson: text("deep_questions_json").notNull().default("[]"),
  essayAiUsed: integer("essay_ai_used").notNull().default(0),
  selfExamsUsed: integer("self_exams_used").notNull().default(0),
  explanationsJson: text("explanations_json").notNull().default("[]"),
  casioTrialsUsed: integer("casio_trials_used").notNull().default(0),
}, (table) => [
  primaryKey({ columns: [table.studentId, table.dateVn] }),
]);

export const commercialRefundClawbacks = sqliteTable("commercial_refund_clawbacks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderRef: text("order_ref").notNull(),
  studentId: integer("student_id").notNull(),
  refundKind: text("refund_kind").notNull(),
  refundAmountVnd: integer("refund_amount_vnd").notNull(),
  keptScopesJson: text("kept_scopes_json").notNull().default("[]"),
  clawbackTripwireVnd: integer("clawback_tripwire_vnd").notNull().default(0),
  clawbackAffiliateVnd: integer("clawback_affiliate_vnd").notNull().default(0),
  clawbackShuffleCredits: integer("clawback_shuffle_credits").notNull().default(0),
  createdAtMs: integer("created_at_ms").notNull(),
});

export const courseTeachers = sqliteTable("course_teachers", {
  courseId: integer("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  teacherId: integer("teacher_id").notNull().references(() => teachers.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["primary_owner", "co_teacher", "ta"] }).notNull(),
  canPublishOpenLink: integer("can_publish_open_link", { mode: "boolean" }).notNull().default(false),
  assignedAttemptIdsJson: text("assigned_attempt_ids_json").notNull().default("[]"),
  status: text("status", { enum: ["active", "revoked"] }).notNull().default("active"),
  rowVer: integer("row_ver").notNull().default(1),
  updatedAtMs: integer("updated_at_ms").notNull(),
}, (table) => [
  primaryKey({ columns: [table.courseId, table.teacherId] }),
]);

export const ownershipTransferRequests = sqliteTable("ownership_transfer_requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  resourceKind: text("resource_kind").notNull(),
  resourceId: integer("resource_id").notNull(),
  fromTeacherId: integer("from_teacher_id").notNull(),
  toTeacherId: integer("to_teacher_id").notNull(),
  status: text("status", { enum: ["pending", "accepted", "cancelled", "expired"] }).notNull().default("pending"),
  expiresAtMs: integer("expires_at_ms").notNull(),
  createdAtMs: integer("created_at_ms").notNull(),
  decidedAtMs: integer("decided_at_ms"),
});

export const approvalTickets = sqliteTable("approval_tickets", {
  id: text("id").primaryKey(),
  planHash: text("plan_hash").notNull().unique(),
  canonicalPlanJson: text("canonical_plan_json").notNull(),
  actionName: text("action_name").notNull(),
  requesterId: text("requester_id").notNull(),
  approverId: text("approver_id"),
  isBreakGlass: integer("is_break_glass", { mode: "boolean" }).notNull().default(false),
  breakGlassReason: text("break_glass_reason").notNull().default(""),
  incidentRef: text("incident_ref").notNull().default(""),
  webauthnCredId: text("webauthn_cred_id"),
  es256Signature: text("es256_signature"),
  witnessCosig: text("witness_cosig"),
  nonce256b: text("nonce_256b").notNull().unique(),
  nonceUsed: integer("nonce_used", { mode: "boolean" }).notNull().default(false),
  status: text("status", { enum: ["pending", "approved", "consumed", "rejected"] }).notNull().default("pending"),
  createdAtMs: integer("created_at_ms").notNull(),
  expiresAtMs: integer("expires_at_ms").notNull(),
  consumedAtMs: integer("consumed_at_ms"),
  reviewDueAtMs: integer("review_due_at_ms"),
  reviewClosedBy: text("review_closed_by"),
  reviewClosedAtMs: integer("review_closed_at_ms"),
});

export const actorMutationWindows = sqliteTable("actor_mutation_windows", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  windowKey: text("window_key").notNull(),
  actionFamily: text("action_family").notNull(),
  affectedCount: integer("affected_count").notNull(),
  committedAtMs: integer("committed_at_ms").notNull(),
});

export const cliPersonalTokens = sqliteTable("cli_personal_tokens", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  principalKind: text("principal_kind", { enum: ["owner", "teacher"] }).notNull(),
  principalId: integer("principal_id").notNull(),
  label: text("label").notNull().default(""),
  tokenHash: text("token_hash").notNull().unique(),
  scopesJson: text("scopes_json").notNull().default("[]"),
  sessionEpoch: integer("session_epoch").notNull().default(1),
  expiresAtMs: integer("expires_at_ms").notNull(),
  revokedAtMs: integer("revoked_at_ms"),
  createdAtMs: integer("created_at_ms").notNull(),
});

export const guestAttemptPins = sqliteTable("guest_attempt_pins", {
  attemptId: integer("attempt_id").primaryKey().references(() => examAttempts.id, { onDelete: "cascade" }),
  linkId: integer("link_id").notNull().references(() => examShareLinks.id, { onDelete: "cascade" }),
  pinHash: text("pin_hash").notNull(),
  claimedByStudentId: integer("claimed_by_student_id"),
  claimedAtMs: integer("claimed_at_ms"),
  createdAtMs: integer("created_at_ms").notNull(),
});

export const studentCryptoKeys = sqliteTable("student_crypto_keys", {
  studentId: integer("student_id").primaryKey(),
  kekKid: text("kek_kid").notNull(),
  wrappedDek: text("wrapped_dek").notNull(),
  shreddedAtMs: integer("shredded_at_ms"),
  updatedAtMs: integer("updated_at_ms").notNull(),
});

export const erasureTombstones = sqliteTable("erasure_tombstones", {
  tombstoneHash: text("tombstone_hash").primaryKey(),
  studentIdHint: integer("student_id_hint"),
  erasedAtMs: integer("erased_at_ms").notNull(),
  wormReceiptSig: text("worm_receipt_sig").notNull().default(""),
});

export const auditOutbox = sqliteTable("audit_outbox", {
  seqNo: integer("seq_no").primaryKey({ autoIncrement: true }),
  occurredAtMs: integer("occurred_at_ms").notNull(),
  actorKey: text("actor_key").notNull(),
  actionName: text("action_name").notNull(),
  sensitivity: text("sensitivity").notNull(),
  scope: text("scope").notNull(),
  resourceRef: text("resource_ref").notNull(),
  decision: text("decision").notNull(),
  planHash: text("plan_hash").notNull().default(""),
  prevHash: text("prev_hash").notNull(),
  eventHash: text("event_hash").notNull(),
  shippedAtMs: integer("shipped_at_ms"),
  wormReceipt: text("worm_receipt").notNull().default(""),
});

export const writeIdempotencyLedger = sqliteTable("write_idempotency_ledger", {
  dedupeKey: text("dedupe_key").primaryKey(),
  actorKey: text("actor_key").notNull(),
  sessionEpoch: integer("session_epoch").notNull(),
  entitlementVer: integer("entitlement_ver").notNull(),
  actionName: text("action_name").notNull(),
  responseJson: text("response_json").notNull(),
  createdAtMs: integer("created_at_ms").notNull(),
});
