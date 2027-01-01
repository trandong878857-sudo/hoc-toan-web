export type ShuffleActor = | { ok: true; isOwner: true; teacherId: 0; email: string } | { ok: true; isOwner: false; teacherId: number; email: string }
  | { ok: false; status: number; error: string }; export interface ShuffleAuthDeps {
  findTeacherSessionByToken: (token: string) => Promise<{ teacherId: number; expiresAt: Date } | null>;
  findTeacherById: (teacherId: number) => Promise<{ id: number; email: string; status: string } | null>; isOwnerRequest: (req: Request) => boolean; }
export async function authorizeDocxShuffleWithDeps(req: Request, url: URL, deps: ShuffleAuthDeps,): Promise<ShuffleActor> {
  const token = (req.headers.get("x-teacher-token") ?? url.searchParams.get("teacherToken") ?? "").trim(); if (token.length >= 20) {
    const session = await deps.findTeacherSessionByToken(token); if (!session || session.expiresAt.getTime() <= Date.now()) {
      return { ok: false, status: 401, error: "Phiên đăng nhập giáo viên đã hết hạn. Hãy đăng nhập lại." }; }
    const teacher = await deps.findTeacherById(session.teacherId); if (!teacher || teacher.status !== "approved") {
      return { ok: false, status: 403, error: "Tài khoản giáo viên chưa được kích hoạt hoặc đã tạm khóa." }; }
    return { ok: true, isOwner: false, teacherId: teacher.id, email: teacher.email }; }
  if (deps.isOwnerRequest(req)) { return { ok: true, isOwner: true, teacherId: 0, email: "owner@local" }; }
  return { ok: false, status: 401, error: "Hãy đăng nhập bằng tài khoản giáo viên để sử dụng máy trộn đề." }; }
