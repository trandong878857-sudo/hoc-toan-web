// Typed RPC client. Types come straight from `server/src/actions.ts` — no
// codegen. `createActionClient` returns a proxy that POSTs `{action, args}`
// to `./actions` and returns the typed response.
//
// `import type { Actions }` is type-only by design: the client bundle never
// pulls in any server runtime (bun:sqlite, file APIs, etc.). With
// `verbatimModuleSyntax: true`, dropping `type` is a compile error.

import type { Actions } from "../../server/src/actions";
import { createActionClient } from "./standalone/client-shim";

const rawApi = createActionClient<typeof Actions>();

// Mọi lời gọi action từ client đều làm việc trên dữ liệu thật.

// ===== Phiên đăng nhập giáo viên ngoài (đa giáo viên, Giai đoạn 1) =====
// Token phiên giáo viên lưu ở localStorage (khác phiên học sinh chỉ sống
// trong React state và mất khi tải lại trang — giáo viên phải giữ đăng
// nhập giữa các lần vào). Token chỉ là mã phiên: máy chủ tra cứu bằng
// hash SHA-256 rồi mới tin teacherId — client KHÔNG BAO GIỜ tự xưng
// teacherId. Proxy bên dưới tự gắn `teacherToken` vào mọi lời gọi action
// khi có token; các action không khai báo teacherToken
// thì Zod lược bỏ — nên không cần sửa từng chỗ gọi.
const TEACHER_TOKEN_KEY = "ht-teacher-token";

export function getTeacherToken(): string | null {
  try {
    return window.localStorage.getItem(TEACHER_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setTeacherToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TEACHER_TOKEN_KEY, token);
    else window.localStorage.removeItem(TEACHER_TOKEN_KEY);
  } catch {
    // Trình duyệt chặn lưu trữ thì phiên giáo viên chỉ sống trong lần tải này.
  }
}

export const api = new Proxy(rawApi, {
  get(target, prop, receiver) {
    const value = Reflect.get(target, prop, receiver);
    if (typeof value !== "function") return value;
    return (args?: Record<string, unknown>) => {
      const base = args ?? {};
      const next = { ...base };
      const token = getTeacherToken();
      if (token && !("teacherToken" in next)) next.teacherToken = token;
      return (value as (a: Record<string, unknown>) => unknown)(next);
    };
  },
}) as typeof rawApi;

// Re-exported for convenience so client code can do
//
//     import { api, type ApiResponse } from "./api";
//     type Article = ApiResponse<typeof api, "listArticles">["articles"][number];
//
// They are also available directly from "./standalone/client-shim".
import type { ApiRequest as ShimApiRequest, ApiResponse as ShimApiResponse } from "./standalone/client-shim";
export type { ApiRequest, ApiResponse } from "./standalone/client-shim";

// ===== Link thi trực tuyến: /thi/<token> =====
// Các kiểu dưới đây SUY RA TRỰC TIẾP từ contract máy chủ
// (server/src/actions.ts) qua ApiRequest/ApiResponse — máy chủ đổi contract
// thì client báo lỗi biên dịch ngay thay vì lệch ngầm. Quy ước cần nhớ:
// mọi mốc thời gian máy chủ trả là SỐ ms epoch (không phải chuỗi ISO),
// điểm là thang 1000 (1000 = 10,0 điểm).
export type ExamShareResultVisibility = "immediate" | "after_close" | "never";

export type ExamShareLinkConfig = ShimApiRequest<typeof api, "createExamShareLink">["config"];
export type ExamShareLinkConfigPatch = ShimApiRequest<typeof api, "updateExamShareLink">["config"];
export type ExamShareLinkItem = ShimApiResponse<typeof api, "listExamShareLinks">["links"][number];
export type PublicExamInfo = ShimApiResponse<typeof api, "getPublicExamByToken">;
export type ExamAttemptQuestion = ShimApiResponse<typeof api, "startExamAttempt">["questions"][number];
export type ExamAttemptStart = ShimApiResponse<typeof api, "startExamAttempt">;
export type ExamAttemptSubmitResult = ShimApiResponse<typeof api, "submitExamAttempt">;
export type ExamAttemptResult = ShimApiResponse<typeof api, "getExamAttemptResult">;
export type ExamAttemptResultItem = ExamAttemptSubmitResult["results"][number];
export type ExamLinkAttemptRow = ShimApiResponse<typeof api, "getExamLinkResults">["results"][number];

// Link chia sẻ đề thi: origin thật của app + /thi/<token> (app standalone
// chạy trên domain thật nên window.location.origin là đúng — khác với bản
// Space chạy trong iframe của Muse).
export function examShareUrl(token: string): string {
  return `${window.location.origin}/thi/${token}`;
}

export interface ExamLinkActions {
  createExamShareLink: (args: { examId?: number; libraryExamId?: number; config: ExamShareLinkConfig }) => Promise<{ linkId: number; token: string }>;
  listExamShareLinks: (args: { examId?: number; libraryExamId?: number }) => Promise<{ links: ExamShareLinkItem[] }>;
  updateExamShareLink: (args: { linkId: number; config: Partial<ExamShareLinkConfig> }) => Promise<{ ok: boolean }>;
  setExamShareLinkEnabled: (args: { linkId: number; enabled: boolean }) => Promise<{ ok: boolean }>;
  deleteExamShareLink: (args: { linkId: number }) => Promise<{ ok: boolean }>;
  getPublicExamByToken: (args: { token: string }) => Promise<PublicExamInfo>;
  startExamAttempt: (args: { token: string; password?: string; sessionToken?: string; guestName?: string; guestClass?: string; guestToken?: string }) => Promise<ExamAttemptStart>;
  saveExamAnswer: (args: { attemptId: number; questionId: number; selectedValue: string; sessionToken?: string; guestToken?: string }) => Promise<{ ok?: boolean; finalized?: boolean }>;
  recordTabSwitch: (args: { attemptId: number; sessionToken?: string; guestToken?: string }) => Promise<{ tabSwitchCount: number; autoSubmitted: boolean }>;
  submitExamAttempt: (args: { attemptId: number; sessionToken?: string; guestToken?: string; questionTimesMs?: Record<string, number> }) => Promise<ExamAttemptResult>;
  getExamAttemptResult: (args: { attemptId: number; sessionToken?: string; guestToken?: string }) => Promise<ExamAttemptResult>;
  getExamLinkResults: (args: { linkId: number }) => Promise<{ attempts: ExamLinkAttemptRow[] }>;
}

// ===== Thư viện đề + thao tác hàng loạt kiểu Gmail (13/12/2026) =====
// Nháp (status draft) tách khỏi Riêng tư (visibility private): duyệt
// thành hoàn thiện không tự công khai; chỉ đề/câu hoàn thiện mới đổi
// được công khai (địa cầu) / riêng tư (khóa). Kiểu suy ra trực tiếp từ
// contract máy chủ như các kiểu link thi ở trên.
export type LibraryExamSummary = ShimApiResponse<typeof api, "listExamLibrary">["exams"][number];
export type LibraryExamDetail = NonNullable<ShimApiResponse<typeof api, "getExamLibraryItem">["exam"]>;
export type BulkStatusAction = ShimApiRequest<typeof api, "bulkUpdateLibraryExams">["action"];
export type BulkUpdateLibraryExamsRequest = ShimApiRequest<typeof api, "bulkUpdateLibraryExams">;
export type BulkUpdateLibraryExamsResponse = ShimApiResponse<typeof api, "bulkUpdateLibraryExams">;
export type BulkUpdateBankQuestionsRequest = ShimApiRequest<typeof api, "bulkUpdateBankQuestions">;
export type BulkUpdateBankQuestionsResponse = ShimApiResponse<typeof api, "bulkUpdateBankQuestions">;

// ===== Khảo công thức 90 giây & Sổ tay công thức 3 tầng =====
export type ExamFormulaGateMode = "off" | "recommended" | "required";
export type PreExamFormulaDrillRequest = ShimApiRequest<typeof api, "getPreExamFormulaDrill">;
export type PreExamFormulaDrillResponse = ShimApiResponse<typeof api, "getPreExamFormulaDrill">;
export type PreExamFormulaDrillCard = PreExamFormulaDrillResponse["cards"][number];
export type SubmitFormulaDrillAnswerRequest = ShimApiRequest<typeof api, "submitFormulaDrillAnswer">;
export type SubmitFormulaDrillAnswerResponse = ShimApiResponse<typeof api, "submitFormulaDrillAnswer">;
export type FormulaHandbookRequest = ShimApiRequest<typeof api, "listFormulaHandbook">;
export type FormulaHandbookResponse = ShimApiResponse<typeof api, "listFormulaHandbook">;
export type FormulaHandbookCard = FormulaHandbookResponse["cards"][number];

// ===== Thu phí Học sinh Plus =====
export type StudentPlusStatus = ShimApiResponse<typeof api, "getStudentPlusStatus">;
export type StudentPlusPackageItem = StudentPlusStatus["packages"][number];
export type UnlockQuestionExplanationResponse = ShimApiResponse<typeof api, "unlockQuestionExplanation">;
export type CreateStudentPlusOrderResponse = ShimApiResponse<typeof api, "createStudentPlusOrder">;
export type StudentPlusOrderStatusResponse = ShimApiResponse<typeof api, "getStudentPlusOrderStatus">;
export type StudentPlusAdminOverview = ShimApiResponse<typeof api, "getStudentPlusAdminOverview">;

// ===== Trợ giảng Hỏi sâu bước chưa hiểu =====
export type AskSolutionStepTutorRequest = ShimApiRequest<typeof api, "askSolutionStepTutor">;
export type AskSolutionStepTutorResponse = ShimApiResponse<typeof api, "askSolutionStepTutor">;
export type MarkStepTutorUnderstoodResponse = ShimApiResponse<typeof api, "markStepTutorUnderstood">;

// ===== Lộ trình 3 Tab Học sinh (migration 0066) =====
export type SaveStudentCommitmentProfileRequest = ShimApiRequest<typeof api, "saveStudentCommitmentProfile">;
export type SaveStudentCommitmentProfileResponse = ShimApiResponse<typeof api, "saveStudentCommitmentProfile">;
export type ParseClassroomBlueprintResponse = ShimApiResponse<typeof api, "parseClassroomBlueprintWithAi">;
export type StudentTodayHubResponse = ShimApiResponse<typeof api, "getStudentTodayHub">;
export type StudentReviewHubResponse = ShimApiResponse<typeof api, "getStudentReviewHub">;

// ===== Chế độ Thương mại & Tuân thủ Pháp lý Bộ Công Thương (migration 0069) =====
export type PublicComplianceConfig = ShimApiResponse<typeof api, "getPublicComplianceConfig">;
export type SaveComplianceConfigRequest = ShimApiRequest<typeof api, "saveComplianceConfig">;
