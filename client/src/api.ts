import { recordHandledCatchV605 } from "./runtimeSafetyV605";
import type { Actions } from "../../server/src/actions"; import { createActionClient } from "./standalone/client-shim";
const rawApi = createActionClient<typeof Actions>(); const TEACHER_TOKEN_KEY = "ht-teacher-token"; export function getTeacherToken(): string | null { try {
    window.localStorage.removeItem(TEACHER_TOKEN_KEY); } catch (_errV605) { recordHandledCatchV605(_errV605); }
  return null; }
export function setTeacherToken(token: string | null): void { void token; try { window.localStorage.removeItem(TEACHER_TOKEN_KEY); } catch (_errV605) { recordHandledCatchV605(_errV605); } }
export const api = new Proxy(rawApi, { get(target, prop, receiver) { const value = Reflect.get(target, prop, receiver);
    if (typeof value !== "function") return value; return (args?: Record<string, unknown>) => { const base = args ?? {}; const next = { ...base };
      const token = getTeacherToken(); if (token && !("teacherToken" in next)) next.teacherToken = token;
      return (value as (a: Record<string, unknown>) => unknown)(next); }; }, }) as typeof rawApi;
import type { ApiRequest as ShimApiRequest, ApiResponse as ShimApiResponse } from "./standalone/client-shim";
export type { ApiRequest, ApiResponse } from "./standalone/client-shim"; export type ExamShareResultVisibility = "immediate" | "after_close" | "never";
export type ExamShareLinkConfig = ShimApiRequest<typeof api, "createExamShareLink">["config"];
export type ExamShareLinkConfigPatch = ShimApiRequest<typeof api, "updateExamShareLink">["config"];
export type ExamShareLinkItem = ShimApiResponse<typeof api, "listExamShareLinks">["links"][number];
export type PublicExamInfo = ShimApiResponse<typeof api, "getPublicExamByToken">;
export type ExamAttemptQuestion = ShimApiResponse<typeof api, "startExamAttempt">["questions"][number];
export type ExamAttemptStart = ShimApiResponse<typeof api, "startExamAttempt">;
export type ExamAttemptSubmitResult = ShimApiResponse<typeof api, "submitExamAttempt">;
export type ExamAttemptResult = ShimApiResponse<typeof api, "getExamAttemptResult">;
export type ExamAttemptResultItem = ExamAttemptSubmitResult["results"][number];
export type ExamLinkAttemptRow = ShimApiResponse<typeof api, "getExamLinkResults">["results"][number]; export function examShareUrl(token: string): string {
  return `${window.location.origin}/thi/${token}`; }
export interface ExamLinkActions {
  createExamShareLink: (args: { examId?: number; libraryExamId?: number; config: ExamShareLinkConfig }) => Promise<{ linkId: number; token: string }>;
  listExamShareLinks: (args: { examId?: number; libraryExamId?: number }) => Promise<{ links: ExamShareLinkItem[] }>;
  updateExamShareLink: (args: { linkId: number; config: Partial<ExamShareLinkConfig> }) => Promise<{ ok: boolean }>;
  setExamShareLinkEnabled: (args: { linkId: number; enabled: boolean }) => Promise<{ ok: boolean }>;
  deleteExamShareLink: (args: { linkId: number }) => Promise<{ ok: boolean }>; getPublicExamByToken: (args: { token: string }) => Promise<PublicExamInfo>;
  startExamAttempt: (args: { token: string; password?: string; sessionToken?: string; guestName?: string; guestClass?: string; guestToken?: string }) => Promise<ExamAttemptStart>;
  saveExamAnswer: (args: { attemptId: number; questionId: number; selectedValue: string; sessionToken?: string; guestToken?: string }) => Promise<{ ok?: boolean; finalized?: boolean }>;
  recordTabSwitch: (args: { attemptId: number; sessionToken?: string; guestToken?: string }) => Promise<{ tabSwitchCount: number; autoSubmitted: boolean }>;
  submitExamAttempt: (args: { attemptId: number; sessionToken?: string; guestToken?: string; questionTimesMs?: Record<string, number> }) => Promise<ExamAttemptResult>;
  getExamAttemptResult: (args: { attemptId: number; sessionToken?: string; guestToken?: string }) => Promise<ExamAttemptResult>;
  getExamLinkResults: (args: { linkId: number }) => Promise<{ attempts: ExamLinkAttemptRow[] }>; }
export type LibraryExamSummary = ShimApiResponse<typeof api, "listExamLibrary">["exams"][number];
export type LibraryExamDetail = NonNullable<ShimApiResponse<typeof api, "getExamLibraryItem">["exam"]>;
export type BulkStatusAction = ShimApiRequest<typeof api, "bulkUpdateLibraryExams">["action"];
export type BulkUpdateLibraryExamsRequest = ShimApiRequest<typeof api, "bulkUpdateLibraryExams">;
export type BulkUpdateLibraryExamsResponse = ShimApiResponse<typeof api, "bulkUpdateLibraryExams">;
export type BulkUpdateBankQuestionsRequest = ShimApiRequest<typeof api, "bulkUpdateBankQuestions">;
export type BulkUpdateBankQuestionsResponse = ShimApiResponse<typeof api, "bulkUpdateBankQuestions">;
export type ExamFormulaGateMode = "off" | "recommended" | "required";
export type PreExamFormulaDrillRequest = ShimApiRequest<typeof api, "getPreExamFormulaDrill">;
export type PreExamFormulaDrillResponse = ShimApiResponse<typeof api, "getPreExamFormulaDrill">;
export type PreExamFormulaDrillCard = PreExamFormulaDrillResponse["cards"][number];
export type SubmitFormulaDrillAnswerRequest = ShimApiRequest<typeof api, "submitFormulaDrillAnswer">;
export type SubmitFormulaDrillAnswerResponse = ShimApiResponse<typeof api, "submitFormulaDrillAnswer">;
export type FormulaHandbookRequest = ShimApiRequest<typeof api, "listFormulaHandbook">;
export type FormulaHandbookResponse = ShimApiResponse<typeof api, "listFormulaHandbook">;
export type FormulaHandbookCard = FormulaHandbookResponse["cards"][number]; export type StudentPlusStatus = ShimApiResponse<typeof api, "getStudentPlusStatus">;
export type StudentPlusPackageItem = StudentPlusStatus["packages"][number];
export type UnlockQuestionExplanationResponse = ShimApiResponse<typeof api, "unlockQuestionExplanation">;
export type CreateStudentPlusOrderResponse = ShimApiResponse<typeof api, "createStudentPlusOrder">;
export type StudentPlusOrderStatusResponse = ShimApiResponse<typeof api, "getStudentPlusOrderStatus">;
export type StudentPlusAdminOverview = ShimApiResponse<typeof api, "getStudentPlusAdminOverview">;
export type AskSolutionStepTutorRequest = ShimApiRequest<typeof api, "askSolutionStepTutor">;
export type AskSolutionStepTutorResponse = ShimApiResponse<typeof api, "askSolutionStepTutor">;
export type MarkStepTutorUnderstoodResponse = ShimApiResponse<typeof api, "markStepTutorUnderstood">;
export type SaveStudentCommitmentProfileRequest = ShimApiRequest<typeof api, "saveStudentCommitmentProfile">;
export type SaveStudentCommitmentProfileResponse = ShimApiResponse<typeof api, "saveStudentCommitmentProfile">;
export type ParseClassroomBlueprintResponse = ShimApiResponse<typeof api, "parseClassroomBlueprintWithAi">;
export type StudentTodayHubResponse = ShimApiResponse<typeof api, "getStudentTodayHub">;
export type StudentReviewHubResponse = ShimApiResponse<typeof api, "getStudentReviewHub">;
export type PublicComplianceConfig = ShimApiResponse<typeof api, "getPublicComplianceConfig">;
export type SaveComplianceConfigRequest = ShimApiRequest<typeof api, "saveComplianceConfig">;
