import { DigitalSatExamService } from './digitalSatExamService'; export const digitalSatRpcHandlers = {
  startOrResumeSatAttempt: (db: any, userId: number, payload: any) => new DigitalSatExamService(db).startOrResumeSatAttempt(userId, Number(payload.examId)),
  saveSatModuleDraft: (db: any, userId: number, payload: any) => new DigitalSatExamService(db).saveModuleDraft(userId, Number(payload.attemptId),
      payload.moduleIndex === 2 ? 2 : 1, payload.draftMap || {}), submitSatModule1AndRoute: (db: any, userId: number, payload: any) =>
    new DigitalSatExamService(db).submitModule1AndRoute(userId, Number(payload.attemptId), payload.finalDraftMap || {}),
  submitSatModule2AndFinish: (db: any, userId: number, payload: any) => new DigitalSatExamService(db).submitModule2AndFinish(userId, Number(payload.attemptId),
      payload.finalDraftMap || {}), getSatAttemptReview: (db: any, userId: number, payload: any) =>
    new DigitalSatExamService(db).getAttemptReview(userId, Number(payload.attemptId)), };
