# Actions inventory — Học Toán Online (standalone) — for multi-teacher Phase 1

- **Date:** 2026-12-02. **Read-only task:** no source file was modified.
- **Files inventoried:** `server/src/actions.ts` (9,729 lines), `server/src/privileged.ts`
  (1,176 lines), plus the runtime that gives them meaning:
  `server/src/standalone/shim.ts` (`defineAction`, `Ctx`, `Viewer`),
  `server/src/standalone/ctx.ts` (`makeCtx`), `server/src/standalone/server.ts`
  (POST `/actions` dispatcher + owner login), `server/src/standalone/owner.ts`
  (owner cookie/session), `server/src/standalone/mail.ts` (OTP mail),
  `server/src/schema.ts` (58 tables), `server/.generated/privileged.contract.ts`.
- **Method:** static analysis (grep + a Python parse of all 136 `defineAction`
  blocks). "Read" = table appears in a `db.select().from(schema.X)` / join in
  the action body; "Write" = table appears in `db.insert/update/delete(schema.X)`
  in the body. Tables reached only through a shared helper are marked **†** and
  listed in the notes under §5 and in §6 — the per-action table does **not** silently expand
  helper calls, so check the notes before scoping a table.
- **Headline for Phase 1:** there is **no `owner_id` column anywhere**
  (`grep owner_id|ownerId` over `server/src/` = 0 hits), no teacher-identity
  concept at all, and exactly **one** owner. Every list/create action currently
  scopes only by the client-supplied `demo` boolean (`is_demo`), never by
  teacher. The owner gate is binary (`ctx.viewer?.isOwner === true`); the
  student gate is per-student (`sessionToken` / `accessCode` → `studentByCreds`),
  never per-teacher.

## 1. How actions are defined and exported

`server/src/actions.ts:1` imports the whole action framework from the shim:

```ts
import { defineAction, z, type ActionsModule, type Ctx } from "./standalone/shim";
import { Privileged } from "../.generated/privileged.contract";
import { sendLoginCodeEmail } from "./standalone/mail";
import { and, asc, desc, eq, inArray, lt } from "drizzle-orm";
import * as schema from "./schema";
```

Lines 1–3893 are module-level helpers (auth, AI chains, grading, TeX, demo
seed, …). The actions themselves are **one object literal**, `server/src/actions.ts:3894`:

```ts
export const Actions = {
  getWorkspace: defineAction({
    description: "Tải toàn bộ không gian làm việc của giáo viên: ...",
    request: z.object({ demo: z.boolean().optional() }),
    response: z.object({ isOwner: z.boolean(), courses: z.array(…), … }),
    async handler(ctx, args) { … },
  }),
  …
} satisfies ActionsModule;
```

`defineAction` itself is a trivial brand wrapper — `server/src/standalone/shim.ts:259-272`:

```ts
export function defineAction<Req extends z.ZodType, Res extends z.ZodType>(
  spec: ActionFactoryInput<Ctx, Req, Res>,
): ActionDefinition<Ctx, Req, Res> {
  return { __brand: ACTION_BRAND, ...spec };
}
```

So each action = `{ description?, request: zod, response: zod,
privileged?: PrivilegedContract[], handler: (ctx, args) => Promise<res> }`.
`handler` receives **`ctx: Ctx`** (shim.ts `Ctx` interface: `slug, invocationId,
spaceDir, db: SpaceDbAccessor, viewer?: Viewer, blobs, executePrivileged,
agent, inference, tool, emit, invalidateQueries`). The DB handle is always
`const db = ctx.db<typeof schema>();` (first occurrence actions.ts:43; repeated
in essentially every handler). `ctx.invalidateQueries()` is a **no-op** in
standalone (`server/src/standalone/ctx.ts` — "client đã tự invalidate sau
mutation"); `ctx.inference.complete` throws; `ctx.agent.spawnTask` returns
`{ok:false}`.

**Dispatch** — `server/src/standalone/server.ts:55-114` (`handleActions`,
POST `/actions`): body `{action, args, actionCallId}` → look up
`(Actions as any)[name]` (404 if unknown) → `def.request.safeParse(body.args)`
(400 on invalid args) → `makeCtx(rt, ownerViewer(req))` → `def.handler(ctx,
parsed.data)` raced against a **3,600,000 ms (1 h) timeout**
(`ACTION_TIMEOUT_MS`, server.ts:35) → `def.response.safeParse(result)` (500 if
the handler returns something outside its response schema). Errors whose
message starts with `Chỉ chủ sở hữu` or `Chế độ Demo` map to **403**, everything
else to **500** (`statusForError`, server.ts:49-53).

**Count: 136 actions** (`grep -c "defineAction({"` = 136), lines 3895–9728.

## 2. The owner-gate pattern

Two helpers, `server/src/actions.ts:16-36`:

```ts
function requireOwner(ctx: Ctx) {
  if (ctx.viewer?.isOwner !== true) throw new Error("Chỉ chủ sở hữu mới có thể thực hiện thao tác này.");
}
function requireOwnerOrDemo(ctx: Ctx, demo: boolean) {
  if (!demo) requireOwner(ctx);
}
```

with the scope flag derived from a **client-supplied** arg
(actions.ts:29-31):

```ts
function demoOf(args: { demo?: boolean } | undefined): boolean {
  return Boolean(args?.demo);
}
```

Gate distribution over the 136 actions (counted per action body):

| Gate | Count | Meaning |
|---|---|---|
| `requireOwner(ctx)` | **38** | Owner only, even in Demo. Secrets, AI keys, share links, video-upload sessions, `markOrderPaid`, `analyzeWorksheetPhoto`, `uploadBankImage`. |
| `requireOwnerOrDemo(ctx, demoOf(args))` | **64** | Owner required for real data; Demo (`demo:true`) bypasses login entirely. Nearly all teacher CRUD: courses, lessons, questions, students, bank, matrices, exams, library, tasks, chat, profile/search/work-log. |
| Inline `ctx.viewer?.isOwner` check only | **4** | `getWorkspace`, `getCourse`, `getGeneratedExam`, `submitGeneratedExam` — public/student-readable, owner gets extra (drafts, unpublished, full lists). |
| **No gate at all** | **30** | Public or student-authenticated (see §4). |

The comment at actions.ts:10-15 states the rule explicitly: a missing viewer
is **not** owner ("KHÔNG được suy ra quyền chủ sở hữu từ việc thiếu viewer").
There is **no `requireTeacher` / role / permission helper** and no per-record
ownership check inside any handler — once `requireOwner[OrDemo]` passes, the
handler touches **all** rows in scope (`is_demo` only). That is the exact seam
Phase 1 must change: `requireOwner` → resolve acting teacher id, and every
`eq(isDemo, demo)` / unfiltered select needs an additional `owner_id` filter.

### Scope helpers (the `is_demo` pattern Phase 1 will mirror)

- `assertCourseScope(ctx, courseId, demo)` (actions.ts:59-64), `assertLessonCourseScope`
  (66-73), `assertStudentScope` (75-80): load the parent row, throw
  `scopeError()` ("Không tìm thấy dữ liệu trong phạm vi hiện tại.", 55-57) if
  `isDemo !== demo`. Child rows (lessons, questions, scores, assignments…)
  have **no** `is_demo` of their own — scope is inherited from the parent and
  every action checks the parent first (comment, actions.ts:20-28).
- `registeredClassesForScope(ctx, demo)` (42-53): distinct `courses.grade` in scope.
- In `schema.ts`, `isDemo` exists on the parent tables only: `courses`,
  `courseRegistrationLinks`, `students`, `bankLessons`, `bankQuestions`,
  `solutionVideos`, `examMatrices`, `generatedExams`, `learningTasks`,
  `teacherChatMessages`, `teacherProfiles`, `teacherWorkLog`,
  `teacherSearchHistory`, `studentOpenEvents`, `libraryExams` (14 tables).
  Child tables (`lessons`, `questions`, `examMatrixRows`,
  `generatedExamQuestions`, `libraryExamQuestions`, `taskAssignments`,
  `examScores`, `quizAttempts`, `studentExamAnswers`, `examShareLinks`,
  `examAttempts`, `examAttemptAnswers`, `courseEnrollments`, …) have **no**
  `is_demo` — exactly the same shape an `owner_id` rollout must handle
  (put it on parents, inherit through joins for children).

## 3. The student-session pattern

### Validation helper (quote verbatim)

`server/src/actions.ts:3030-3042` — the **single** session validator; every
student-token action funnels through it:

```ts
async function studentBySession(ctx: Ctx, sessionToken: string) {
  const db = ctx.db<typeof schema>();
  const tokenHash = await sha256Hex(sessionToken.trim());
  const [session] = await db.select().from(schema.studentSessions).where(eq(schema.studentSessions.tokenHash, tokenHash)).limit(1);
  if (!session || session.expiresAt.getTime() <= Date.now()) throw new Error("Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại bằng email.");
  const [student] = await db.select().from(schema.students).where(eq(schema.students.id, session.studentId)).limit(1);
  if (!student || student.isDemo) throw new Error("Không tìm thấy hồ sơ học sinh cho phiên đăng nhập này.");
  return student;
}
```

Only the **SHA-256 hash** of the token is stored (`studentSessions.tokenHash`);
the raw token is returned once, at login, and never stored or logged.
`SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000` (30 days, actions.ts:129).

### The two student identities and their unification

- **Access code** (legacy / fallback): `studentByCode(ctx, accessCode, demo?)`
  (actions.ts:2883-2912) — `SHA-256(normalizeCode(code))` vs
  `students.accessCodeHash`, scoped by `isDemo` when `demo` is given. Demo has
  a deliberate fallback: an unknown code returns the first demo student
  (comment at 2893-2908).
- **Unifier:** `studentByCreds(ctx, creds)` (actions.ts:3059-3070):

```ts
async function studentByCreds(ctx: Ctx, creds: { accessCode?: string; sessionToken?: string; demo?: boolean }) {
  if (creds.sessionToken) {
    if (creds.demo) throw new Error("Chế độ Demo không dùng phiên đăng nhập email.");
    return studentBySession(ctx, creds.sessionToken);
  }
  if (creds.accessCode) return studentByCode(ctx, creds.accessCode, creds.demo);
  throw new Error("Hãy đăng nhập trước.");
}
```

The shared request fragment is `studentCredsInput` (actions.ts:3052-3056):

```ts
const studentCredsInput = {
  accessCode: z.string().trim().min(4).max(20).optional(),
  sessionToken: z.string().trim().min(20).max(200).optional(),
  demo: z.boolean().optional(),
};
```

Actions that spread `...studentCredsInput` resolve the student via
`studentByCreds` and then use the **resolved `student.id`** — they never trust
a client-supplied `studentId`. The exceptions (raw `studentId` in the request,
trusted as-is) are all owner-gated, see §9.

### How the token travels (no header, no cookie)

- **Transport:** plain `sessionToken` **action argument** inside the JSON body
  of POST `/actions` (same envelope as every other arg). It is **not** a
  header, **not** a cookie, and there is **no server-side student session
  middleware** — validation happens inside each handler via `studentBySession`.
- **Client storage:** React state only — `const [studentSession, setStudentSession]
  = useState("");` (`client/src/App.tsx:3363`). No `localStorage` key for it
  (only the demo student code `ht-demo-student` and UI prefs are persisted);
  a page reload drops the student session and the student must log in again
  (or fall back to access code). `client/src/api.ts` passes it through as an
  ordinary arg, e.g. `startExamAttempt({token, password, sessionToken})`.
- **Logout:** there is **no student-logout action**. Client logout is just
  `setStudentCode(""); setStudentSession("");` (App.tsx:3440). Server-side
  session rows are only removed when a teacher edits a student's email /
  access code (`updateStudent`, actions.ts:6095-6100: deletes that student's
  `studentSessions` + `studentLoginCodes`) or by expiry. `studentSessions`
  has no explicit logout/revoke endpoint.

### The email+OTP login flow (4 actions + 1 teacher helper)

Constants (actions.ts:124-129): `LOGIN_CODE_TTL_MS = 20 min`,
`LOGIN_CODE_COOLDOWN_MS = 60 s`, `LOGIN_CODE_HOURLY_LIMIT = 5`,
`LOGIN_CODE_MAX_ATTEMPTS = 5`, `SESSION_TTL_MS = 30 days`.

| Action (line) | Gate | What it does (tables) |
|---|---|---|
| `requestEmailLoginCode` (6472) | none; `demo` → throws | Finds student by `email + isDemo=false` (`students` R). Rate-limits (60 s cooldown, 5/hour from `studentLoginCodes` R). Generates a random 6-digit code, stores `studentLoginCodes` **W** (`codeHash = SHA-256(email:code)`, `codePlain` also stored in clear for teacher fallback), `expiresAt = now+20 min`. Sends mail via `sendLoginCodeEmail` (see below); on success marks `sentAt` (**W**). Returns `{ok, expiresAt, delivery: "queued" \| "unavailable"}`. If SMTP is unconfigured the code is still stored and `delivery="unavailable"`. |
| `markEmailLoginCodeSent` (6521) | **none, no auth at all** | `studentLoginCodes` **W** (`sentAt`) for a bare `codeId`. Anyone who knows a code id can mark it sent. Low-risk field, but unauthenticated. |
| `verifyEmailLoginCode` (6534) | none; `demo` → throws | Finds student by email (`students` R), takes latest `studentLoginCodes` row (**R**): rejects if used, expired, or `attempts >= 5`; on wrong code increments `attempts` (**W**); on success sets `usedAt` (**W**), mints a 32-byte random hex token, stores `studentSessions` **W** (`tokenHash`, `expiresAt = now+30 d`), returns `{sessionToken, student}`. Code is single-use. |
| `getStudentDashboardBySession` (6568) | none | `studentBySession(args.sessionToken)` → `loadStudentDashboard` † (see §6 note). |
| `getPendingLoginCode` (6578) | `requireOwnerOrDemo` | Teacher fallback: returns the still-valid code **in clear** (`codePlain`) + `sent` flag for a `studentId`. Reads `students`, `studentLoginCodes`. Demo → empty. |

**Mail/OTP sending is NOT a privileged contract.** There is no `sendMail`
contract in `privileged.ts`. OTP mail is sent by a direct import in
`actions.ts:3` — `sendLoginCodeEmail` from `server/src/standalone/mail.ts:75` —
Nodemailer SMTP Gmail (`smtp.gmail.com:465`, `SMTP_USER`/`SMTP_PASS` env,
`SMTP_TEST_MODE=1` writes `.test-mail-last.eml` instead). It is called only
from `requestEmailLoginCode`. No other mail is sent anywhere in the app.

### Other student-authenticated actions (all `none` gate + `studentByCreds` / `studentBySession`)

`submitQuiz` (4690, accessCode-or-session, `assertLessonCourseScope` +
`completeMatchingAssignments` †), `listMyEnrollments` (5778),
`listExamLibrary` / `getExamLibraryItem` (8270/8338, via `resolveLibraryViewer`
— soft-auth: bad token → treated as anonymous, `canManage` only for owner/demo),
`updateMySchoolProfile` (8614), `getMyVideoMarks` (8783), `setVideoMark`
(8801), `logStudentLogin` (8835, writes `studentLoginEvents`),
`recordVideoProgress` (8863), `getStudentMissions` (8899),
`studentCompleteTask` (8933, checks `assignment.studentId === student.id`),
`startExamAttempt` (9528), `saveExamAnswer` (9595), `recordTabSwitch` (9620),
`submitExamAttempt` (9643), `getExamAttemptResult` (9672) — the last four also
call `loadShareAttemptOwner` (actions.ts:3863-3871), which re-checks
`attempt.studentId === student.id` and loads the link.

Student-readable **without any identity**: `getStudentDashboard` (6462,
access code only), `getCourse` (4437, via `resolveCourseAccess` — free/draft
rules + `isEnrolled`), `getGeneratedExam` (7347, published-only unless owner),
`listPublishedExams` (7333), `listSolutionVideos` (8733, public list),
`getPublicExamByToken` (9490, token + optional password hash), `getPublicRegistration`
(5846), `submitPublicRegistration` (5887), `placeOrder` (4739),
`redeemActivationCode` (5750, needs student creds).

## 4. Owner-session validation (cookie, helper, owner vs public vs student)

- **Cookie:** `ht-owner-session` — `OWNER_COOKIE_NAME`
  (`server/src/standalone/owner.ts:23`), HttpOnly, `Path=/`, `SameSite=Lax`,
  `Max-Age` 30 days, `Secure` only if `OWNER_COOKIE_SECURE=1`.
  Value = 32 random bytes hex. Server stores only its SHA-256 in
  `server/config/owner-sessions.json` (chmod 600); password hash (bcrypt, cost
  12) in `server/config/owner.json` (chmod 600). No password configured →
  every owner action 403s.
- **Verification:** `verifyOwnerSession(dir, token)` (owner.ts) — hash-compare
  + expiry check, config re-read from disk on every call (no cache).
  Endpoints: `POST /owner/login` (bcrypt verify → `createOwnerSession` →
  `Set-Cookie`), `POST /owner/setup` (first-time only, 409 if configured),
  `POST /owner/logout` (`revokeOwnerSession` + clear cookie).
- **How it reaches actions:** `ownerViewer(req)` (`server/src/standalone/server.ts:116-121`):

```ts
function ownerViewer(req: Request): Viewer | undefined {
  const token = parseOwnerSessionToken(req.headers.get("cookie"));
  return verifyOwnerSession(STANDALONE_DIR, token)
    ? { kind: "local", isOwner: true }
    : undefined;
}
```

`makeCtx(rt, ownerViewer(req))` puts that into `ctx.viewer`
(`server/src/standalone/ctx.ts`). The three-way distinction is therefore:

| Caller | `ctx.viewer` | How actions see them |
|---|---|---|
| Owner (valid cookie) | `{kind:"local", isOwner:true}` | `requireOwner` passes; `getWorkspace` returns all real courses + pending orders; drafts/unpublished visible. |
| Public / anonymous | `undefined` | `requireOwner` throws; `getWorkspace` returns only `published` + `isDemo=false` courses; `getCourse`/`getGeneratedExam` hide drafts. |
| Student | `undefined` (same as public!) | **Not distinguished by `ctx.viewer` at all.** Student identity comes only from action args (`accessCode` / `sessionToken` → `studentByCreds`/`studentBySession`). A student and a stranger are identical to the owner gate — which is why student actions must each validate the token themselves. |

For Phase 1 this means: a second teacher cannot be represented by
`ctx.viewer` as it stands — the viewer has only a boolean `isOwner`. Either
extend `Viewer` (e.g. `teacherId`) and `ownerViewer` to resolve the cookie to
a teacher, or pass teacher identity another way; and student rows will need
an `owner_id` so that `studentBySession`/`studentByCode` can also return (and
later enforce) which teacher the student belongs to.

## 5. Full inventory — all 136 actions

Gate legend: **O** = `requireOwner(ctx)` · **OD** = `requireOwnerOrDemo(ctx,
demoOf(args))` · **V** = inline `ctx.viewer?.isOwner` only · **–** = no gate.
Student legend: **S** = `sessionToken` → `studentBySession` · **C** =
`accessCode` → `studentByCode` · **B** = both via `studentByCreds` /
`studentCredsInput` · **L** = `resolveLibraryViewer` (soft) · **rawId** = bare
`studentId` request arg trusted as-is (all such actions are owner-gated).
Read/Write list only tables touched **directly in the action body**; **†**
after a table name means "also via a helper — see notes under the table".
`–` in Read/Write means no `schema.*` table is touched directly (pure logic,
blobs, AI, or helper-only — check the notes).

| # | Action (line) | Gate | Student | Read (direct) | Write (direct) |
|---|---|---|---|---|---|
| 1 | `getWorkspace` (3895) | V | – | courses,lessons,orders,questions,settings | – |
| 2 | `getTeacherProfile` (3956) | OD | – | R: teacherProfiles† | – |
| 3 | `getTeacherOnboarding` (3975) | OD | – | courses,students R: teacherProfiles† | – |
| 4 | `completeTeacherOnboarding` (4008) | OD | – | courses R: teacherProfiles† | I:courses W: teacherProfiles† |
| 5 | `resetTeacherOnboarding` (4058) | OD | – | – | W: teacherProfiles† |
| 6 | `extractStudentNamesFromPhoto` (4075) | OD | – | – | – |
| 7 | `setTeacherAvatar` (4107) | OD | – | – | W: teacherProfiles† |
| 8 | `uploadTeacherAvatar` (4121) | OD | – | – | W: teacherProfiles† |
| 9 | `listTeacherWorkLog` (4147) | OD | – | activationCodes,bankQuestions,courses,examMatrices,generatedExams,learningTasks,solutionVideos,students,teacherWorkLog | – |
| 10 | `searchApp` (4192) | OD | – | bankQuestions,courses,examMatrices,generatedExams,learningTasks,solutionVideos,students,teacherSearchHistory | I:teacherSearchHistory D:teacherSearchHistory |
| 11 | `listTeacherSearchHistory` (4244) | OD | – | teacherSearchHistory | – |
| 12 | `clearTeacherSearchHistory` (4257) | OD | – | – | D:teacherSearchHistory |
| 13 | `recordStudentOpen` (4274) | OD | rawId | studentOpenEvents | I:studentOpenEvents |
| 14 | `listFrequentStudents` (4294) | OD | – | studentOpenEvents,students | – |
| 15 | `enterDemo` (4342) | – | – | R: (seedDemoData† reads courses/students) | W: courses†, lessons†, questions†, students†, bankLessons†, bankQuestions†, examMatrices†, examMatrixRows†, generatedExams†, generatedExamQuestions†, solutionVideos†, learningTasks†, taskAssignments† (seed) |
| 16 | `resetDemoData` (4355) | – | – | courses,generatedExams,libraryExams | D:bankLessons,bankQuestions,courseRegistrationLinks,courses,examMatrices,generatedExamQuestions,generatedExams,learningTasks,libraryExamQuestions,libraryExams,schools,solutionVideos,students,teacherChatMessages |
| 17 | `saveCourse` (4386) | OD | – | lessons | I:courses U:courses |
| 18 | `deleteCourse` (4420) | OD | – | lessons | D:courses |
| 19 | `getCourse` (4437) | V | courseAccess,B? | courses,lessons,questions,settings R: courseEnrollments† (resolveCourseAccess) | – |
| 20 | `beginVideoUpload` (4499) | O | – | videoUploadSessions | I:videoUploadSessions D:videoUploadSessions |
| 21 | `uploadVideoChunk` (4526) | O | – | videoUploadChunks,videoUploadSessions | I:videoUploadChunks |
| 22 | `completeVideoUpload` (4554) | O | – | videoUploadChunks,videoUploadSessions | U:videoUploadSessions D:videoUploadChunks |
| 23 | `cancelVideoUpload` (4576) | O | – | videoUploadSessions | D:videoUploadSessions |
| 24 | `addLesson` (4590) | OD | – | lessons | I:lessons U:courses |
| 25 | `deleteLesson` (4644) | OD | – | lessons | D:lessons |
| 26 | `addQuestion` (4660) | OD | – | questions | I:questions |
| 27 | `submitQuiz` (4690) | – | S+C | courses,questions R: lessons†, courses†, questions† | I:quizAttemptAnswers,quizAttempts W: quizAttempts†, quizAttemptAnswers†, taskAssignments† (completeMatchingAssignments) |
| 28 | `placeOrder` (4739) | – | – | courses,settings | I:orders |
| 29 | `listOrders` (4757) | OD | – | orders | – |
| 30 | `markOrderPaid` (4774) | O | – | – | U:orders |
| 31 | `getGeminiSettings` (4793) | O | – | freellmapiApiKeys,freellmapiKeyAttempts,geminiApiKeys,geminiKeyAttempts,geminiWebAttempts,groqApiKeys,groqKeyAttempts,openrouterApiKeys,openrouterKeyAttempts | – |
| 32 | `addGeminiKey` (4986) | O | – | geminiApiKeys | I:geminiApiKeys |
| 33 | `setGeminiKeyEnabled` (5036) | O | – | geminiApiKeys | U:geminiApiKeys |
| 34 | `deleteGeminiKey` (5052) | O | – | geminiApiKeys | D:geminiApiKeys |
| 35 | `testGeminiKey` (5069) | O | – | geminiApiKeys | – |
| 36 | `setGeminiModel` (5102) | O | – | geminiSettings | I:geminiSettings U:geminiSettings |
| 37 | `addGroqKey` (5123) | O | – | groqApiKeys | I:groqApiKeys |
| 38 | `setGroqKeyEnabled` (5170) | O | – | groqApiKeys | U:groqApiKeys |
| 39 | `deleteGroqKey` (5186) | O | – | groqApiKeys | D:groqApiKeys |
| 40 | `testGroqKey` (5203) | O | – | groqApiKeys | – |
| 41 | `setGroqModel` (5236) | O | – | groqSettings | I:groqSettings U:groqSettings |
| 42 | `addOpenRouterKey` (5257) | O | – | openrouterApiKeys | I:openrouterApiKeys |
| 43 | `setOpenRouterKeyEnabled` (5304) | O | – | openrouterApiKeys | U:openrouterApiKeys |
| 44 | `deleteOpenRouterKey` (5320) | O | – | openrouterApiKeys | D:openrouterApiKeys |
| 45 | `testOpenRouterKey` (5337) | O | – | openrouterApiKeys | – |
| 46 | `setOpenRouterModel` (5370) | O | – | openrouterSettings | I:openrouterSettings U:openrouterSettings |
| 47 | `addFreeLLMAPIKey` (5397) | O | – | freellmapiApiKeys | I:freellmapiApiKeys |
| 48 | `setFreeLLMAPIKeyEnabled` (5447) | O | – | freellmapiApiKeys | U:freellmapiApiKeys |
| 49 | `deleteFreeLLMAPIKey` (5463) | O | – | freellmapiApiKeys | D:freellmapiApiKeys |
| 50 | `testFreeLLMAPIKey` (5480) | O | – | freellmapiApiKeys | – |
| 51 | `setFreeLLMAPISettings` (5514) | O | – | freellmapiSettings | I:freellmapiSettings U:freellmapiSettings |
| 52 | `saveGeminiWebBridge` (5539) | O | – | geminiWebSettings | I:geminiWebSettings U:geminiWebSettings |
| 53 | `probeGeminiWebBridge` (5591) | O | – | – | U:geminiWebSettings |
| 54 | `deleteGeminiWebBridge` (5625) | O | – | – | D:geminiWebSettings |
| 55 | `savePaymentInstructions` (5642) | O | – | – | U:settings |
| 56 | `createActivationCodes` (5659) | OD | – | activationCodes | I:activationCodes |
| 57 | `listActivationCodes` (5688) | OD | – | activationCodes,courseEnrollments | – |
| 58 | `setActivationCodeDisabled` (5728) | OD | – | activationCodes | U:activationCodes |
| 59 | `redeemActivationCode` (5750) | – | B | activationCodes,courses | I:courseEnrollments U:activationCodes |
| 60 | `listMyEnrollments` (5778) | – | B | courseEnrollments | – |
| 61 | `getRegistrationLink` (5791) | OD | – | courseRegistrationLinks | – |
| 62 | `createRegistrationLink` (5805) | OD | – | courseRegistrationLinks | I:courseRegistrationLinks U:courseRegistrationLinks |
| 63 | `setRegistrationLinkEnabled` (5827) | OD | – | – | U:courseRegistrationLinks |
| 64 | `getPublicRegistration` (5846) | – | – | courseRegistrationLinks,courses,schools,students | – |
| 65 | `submitPublicRegistration` (5887) | – | – | courseRegistrationLinks,courses,schools,students | I:courseEnrollments,schools,students |
| 66 | `createStudent` (5944) | OD | – | students | I:students |
| 67 | `importStudents` (5980) | OD | – | students | I:students |
| 68 | `exportStudents` (6052) | OD | – | students | – |
| 69 | `updateStudent` (6069) | OD | – | students | U:students D:studentLoginCodes,studentSessions |
| 70 | `deleteStudent` (6115) | OD | – | submissionAnalyses | D:students |
| 71 | `recordExamScore` (6131) | OD | rawId | students | I:examScores |
| 72 | `analyzeWorksheetPhoto` (6164) | O | rawId | questions,students | I:analysisFindings,submissionAnalyses W: submissionAnalyses†, analysisFindings† (via aiComplete helpers) |
| 73 | `listStudentInsights` (6276) | OD | – | bankLessons,examScores,generatedExams,lessons,quizAttemptAnswers,quizAttempts,solutionVideos,studentExamAnswers,studentLoginEvents,students | – |
| 74 | `getStudentDashboard` (6462) | – | C | R: examScores†, quizAttempts†, quizAttemptAnswers†, submissionAnalyses†, analysisFindings†, lessons†, courses†, questions†, students† | – |
| 75 | `requestEmailLoginCode` (6472) | – | – | studentLoginCodes,students | I:studentLoginCodes U:studentLoginCodes |
| 76 | `markEmailLoginCodeSent` (6521) | – | – | – | U:studentLoginCodes |
| 77 | `verifyEmailLoginCode` (6534) | – | – | studentLoginCodes,students | I:studentSessions U:studentLoginCodes |
| 78 | `getStudentDashboardBySession` (6568) | – | S | R: examScores†, quizAttempts†, quizAttemptAnswers†, submissionAnalyses†, analysisFindings†, lessons†, courses†, questions†, students† | – |
| 79 | `getPendingLoginCode` (6578) | OD | rawId | studentLoginCodes,students | – |
| 80 | `listQuestionBank` (6598) | OD | – | bankLessons,bankQuestions,examMatrices,examMatrixRows,generatedExamQuestions,generatedExams | – |
| 81 | `saveBankLesson` (6725) | OD | – | bankLessons,examMatrices,examMatrixRows | I:bankLessons U:bankLessons,bankQuestions,examMatrixRows |
| 82 | `deleteBankLesson` (6767) | OD | – | bankLessons,bankQuestions,examMatrices,examMatrixRows | D:bankLessons |
| 83 | `uploadBankImage` (6789) | O | – | – | I:bankImages |
| 84 | `saveBankQuestion` (6812) | OD | – | bankLessons,bankQuestions | I:bankQuestions U:bankQuestions |
| 85 | `deleteBankQuestion` (6890) | OD | – | bankQuestions,generatedExamQuestions | D:bankQuestions |
| 86 | `checkBankConsistency` (6916) | OD | – | bankLessons,bankQuestions | U:bankQuestions |
| 87 | `saveExamMatrix` (7037) | OD | – | bankLessons,examMatrices | I:examMatrices,examMatrixRows U:examMatrices D:examMatrixRows |
| 88 | `deleteExamMatrix` (7076) | OD | – | examMatrices | D:examMatrices |
| 89 | `generateExam` (7090) | OD | – | bankQuestions,examMatrices,examMatrixRows,generatedExams | I:generatedExamQuestions,generatedExams |
| 90 | `shuffleExamVersions` (7187) | OD | – | generatedExams | I:generatedExamQuestions,generatedExams |
| 91 | `getExamAnswerKey` (7241) | OD | – | generatedExams | – |
| 92 | `deleteGeneratedExam` (7281) | OD | – | generatedExams,learningTasks,taskAssignments | U:generatedExams D:generatedExamQuestions,generatedExams |
| 93 | `setExamPublished` (7310) | OD | – | generatedExams | U:generatedExams |
| 94 | `listPublishedExams` (7333) | – | – | generatedExamQuestions,generatedExams | – |
| 95 | `getGeneratedExam` (7347) | V | – | generatedExamQuestions,generatedExams | – |
| 96 | `submitGeneratedExam` (7373) | V | B | generatedExamQuestions,generatedExams R: lessons†, courses†, questions† | I:studentExamAnswers W: studentExamAnswers†, taskAssignments† (completeMatchingAssignments) |
| 97 | `exportExamTex` (7460) | OD | – | generatedExams | – |
| 98 | `exportExamPdf` (7484) | OD | – | generatedExams | – |
| 99 | `exportExamWord` (7528) | OD | – | generatedExams | – |
| 100 | `analyzeQuestionSource` (7690) | OD | – | bankLessons,geminiApiKeys,groqApiKeys,openrouterApiKeys | – |
| 101 | `listExamLibrary` (8270) | – | L | libraryExamQuestions,libraryExams | – |
| 102 | `getExamLibraryItem` (8338) | – | L | libraryExamQuestions,libraryExams | – |
| 103 | `createExamLibraryItem` (8384) | OD | – | – | I:libraryExamQuestions,libraryExams |
| 104 | `updateExamLibraryMeta` (8428) | OD | – | libraryExams | U:libraryExams |
| 105 | `saveExamLibraryQuestion` (8452) | OD | – | libraryExamQuestions,libraryExams | I:libraryExamQuestions U:libraryExamQuestions,libraryExams |
| 106 | `deleteExamLibraryQuestion` (8496) | OD | – | libraryExamQuestions,libraryExams | U:libraryExams D:libraryExamQuestions |
| 107 | `setExamLibraryPublished` (8515) | OD | – | libraryExams | U:libraryExams |
| 108 | `deleteExamLibraryItem` (8532) | OD | – | libraryExams | D:libraryExams |
| 109 | `addLibraryQuestionToBank` (8549) | OD | – | bankLessons,bankQuestions,libraryExamQuestions,libraryExams | I:bankQuestions U:libraryExamQuestions |
| 110 | `updateMySchoolProfile` (8614) | – | S+C | schools | U:students |
| 111 | `saveSolutionVideo` (8638) | OD | – | bankLessons,solutionVideos | I:solutionVideos U:solutionVideos |
| 112 | `deleteSolutionVideo` (8716) | OD | – | solutionVideos | D:solutionVideos |
| 113 | `listSolutionVideos` (8733) | – | – | solutionVideos,studentVideoMarks | – |
| 114 | `getMyVideoMarks` (8783) | – | B | studentVideoMarks | – |
| 115 | `setVideoMark` (8801) | – | B | solutionVideos,studentVideoMarks | I:studentVideoMarks U:studentVideoMarks |
| 116 | `logStudentLogin` (8835) | – | B | – | I:studentLoginEvents |
| 117 | `recordVideoProgress` (8863) | – | B | solutionVideos,studentVideoProgress | I:studentVideoProgress U:studentVideoProgress |
| 118 | `getStudentMissions` (8899) | – | B | solutionVideos,studentLoginEvents | – |
| 119 | `studentCompleteTask` (8933) | – | B | taskAssignments | U:taskAssignments |
| 120 | `assignLearningTask` (8948) | OD | – | generatedExams,lessons,solutionVideos,students | I:learningTasks,taskAssignments |
| 121 | `setAssignmentStatus` (9004) | OD | – | taskAssignments | U:taskAssignments |
| 122 | `deleteLearningTask` (9027) | OD | – | learningTasks | D:learningTasks |
| 123 | `listTeacherChat` (9063) | OD | – | teacherChatMessages | – |
| 124 | `teacherChat` (9097) | OD | – | bankLessons,bankQuestions,examMatrices,examScores,quizAttemptAnswers,students,teacherChatMessages | I:teacherChatMessages W: teacherChatMessages† |
| 125 | `createExamShareLink` (9365) | O | – | generatedExams | I:examShareLinks |
| 126 | `listExamShareLinks` (9394) | O | – | examAttempts,examShareLinks,generatedExams | – |
| 127 | `updateExamShareLink` (9420) | O | – | examShareLinks | U:examShareLinks |
| 128 | `setExamShareLinkEnabled` (9458) | O | – | examShareLinks | U:examShareLinks |
| 129 | `deleteExamShareLink` (9473) | O | – | examAttempts,examShareLinks | D:examShareLinks |
| 130 | `getPublicExamByToken` (9490) | – | – | examShareLinks,generatedExamQuestions,generatedExams | – |
| 131 | `startExamAttempt` (9528) | – | S | examAttempts,examShareLinks,generatedExams R: generatedExamQuestions†, bankQuestions† (buildShareAttemptQuestions) | I:examAttempts W: examAttempts† |
| 132 | `saveExamAnswer` (9595) | – | S | examAttemptAnswers R: examAttempts†, examShareLinks† | I:examAttemptAnswers U:examAttemptAnswers |
| 133 | `recordTabSwitch` (9620) | – | S | R: examAttempts†, examShareLinks† | U:examAttempts |
| 134 | `submitExamAttempt` (9643) | – | S | R: generatedExams†, generatedExamQuestions†, bankQuestions†, examShareLinks†, examAttempts†, examAttemptAnswers† | W: examAttempts†, studentExamAnswers† |
| 135 | `getExamAttemptResult` (9672) | – | S | R: generatedExams†, generatedExamQuestions†, bankQuestions†, examShareLinks†, examAttempts†, examAttemptAnswers† | – |
| 136 | `getExamLinkResults` (9698) | O | rawId | examAttempts,examShareLinks,students | – |

### Notes on the table († = via helper, not visible in the action body)

- **Teacher profile:** `getTeacherProfile` (3956), `getTeacherOnboarding`
  (3975), `setTeacherAvatar` (4107), `uploadTeacherAvatar` (4121),
  `completeTeacherOnboarding` (4008), `resetTeacherOnboarding` (4058) all go
  through `getTeacherProfileRow` / `upsertTeacherProfile` (actions.ts:3484-3507)
  → `teacherProfiles` (one row per `isDemo` scope; upsert by `isDemo`). This is
  the only "one row per scope" table — the closest existing analogue to a
  per-teacher row, and the natural place for a per-teacher profile once
  `owner_id` exists. Avatar blobs go through `ctx.blobs`, not the DB.
- **Work log:** `logTeacherWork` (3478-3483, swallows its own errors) inserts
  into `teacherWorkLog`; it is called from ~42 sites (most teacher mutations).
  Any new teacher's actions will be logged under the same table with no
  teacher column — add one or the log becomes unattributable.
- **Student dashboard:** `getStudentDashboard` (6462) and
  `getStudentDashboardBySession` (6568) both call `loadStudentDashboard`
  (2996-3028): reads `examScores`, `quizAttempts` (+ join `lessons`, `courses`),
  `quizAttemptAnswers` (+ join `quizAttempts`), `questions` (+ joins, for
  recommendations), `submissionAnalyses` + `analysisFindings` (via
  `loadAnalysesForStudent`, 2913-2957).
- **Share-link attempts:** `submitExamAttempt` (9643) and `getExamAttemptResult`
  (9672) have no direct table refs — everything is via `studentBySession` +
  `loadShareAttemptOwner` (3863-3871) + `finalizeExamAttempt` (3797-3826, writes
  `examAttempts` U + `studentExamAnswers` I) + `gradeShareAttempt` (3779-3795,
  reads `generatedExams`/`generatedExamQuestions`/`bankQuestions` via
  `loadExamRows` 2136-2179, plus `examAttemptAnswers`) + `filterShareAttemptResults`.
  `startExamAttempt` (9528) also calls `buildShareAttemptQuestions` (3842-3854)
  → `loadExamRows`. `saveExamAnswer` / `recordTabSwitch` likewise go through
  `loadShareAttemptOwner`.
- **Task completion side-effect:** `completeMatchingAssignments` (3114-3159,
  reads `learningTasks` + `taskAssignments`, updates `taskAssignments`) is
  called from `submitQuiz` (4731), `submitGeneratedExam` (7443) and
  `recordVideoProgress` (8891). Scoping `taskAssignments` by teacher must also
  scope this helper, or one teacher's submission completes another's tasks.
- **Demo seed:** `enterDemo` (4342, no gate) calls `seedDemoData` (3270-3462),
  which inserts demo `courses`/`lessons`/`questions`/`students`/`bankLessons`/
  `bankQuestions`/`examMatrices`/`examMatrixRows`/`generatedExams`/
  `generatedExamQuestions`/`solutionVideos`/`learningTasks`/`taskAssignments`
  if none exist; `resetDemoData` (4355, no gate) deletes **all** `is_demo=1`
  rows across 14 tables. Both are unauthenticated by design (demo is public).
- **AI-heavy actions:** `analyzeQuestionSource` (7690, OD) is the only action
  calling `rasterizePdf`; `teacherChat` (9097, OD) and
  `extractStudentNamesFromPhoto` (4075, OD) and `analyzeWorksheetPhoto` (6164,
  O) call the `aiComplete`/`runGeminiChain` family (actions.ts:614-1810),
  which fan out to `callGemini`/`callGroq`/`callOpenRouter`/`callFreeLLMAPI`/
  `callGeminiWebAsk` privileged contracts. `exportExamPdf` (7484, OD) →
  `texToPdf`; `exportExamWord` (7528, OD) → `fetchImages`/`svgToPng`/
  `svgsToPng`/`packageDocx`; `exportExamTex` (7460, OD) is pure (no privileged call).
- **Blobs, not tables:** `beginVideoUpload`/`uploadVideoChunk`/
  `completeVideoUpload`/`cancelVideoUpload` (4499-4589, all O) use
  `videoUploadSessions` + `videoUploadChunks` tables plus `ctx.blobs`;
  `deleteCourse`/`deleteLesson`/`uploadBankImage`/`deleteStudent` also delete
  blob keys. Blob keys carry no `owner_id` either.
- **Actions with no direct table touch:** `enterDemo`, `extractStudentNamesFromPhoto`
  (AI only), `getStudentDashboard*` (helper-only, see above),
  `submitExamAttempt`/`getExamAttemptResult` (helper-only). "–" never means
  "does nothing" — read the † notes.

## 6. Focus matrix — the 28 tables from the brief

"R" = read, "W" = write (I/U/D). Only actions touching the table are listed;
† = via helper.

| Table | Read by | Written by |
|---|---|---|
| `courses` | getWorkspace, getTeacherOnboarding, listTeacherWorkLog, searchApp, listOrders, redeemActivationCode, listStudentInsights, assignLearningTask, teacherChat, getCourse, placeOrder, getPublicRegistration, submitPublicRegistration, saveCourse†(via scope checks) | saveCourse (I/U), deleteCourse (D), completeTeacherOnboarding (I), resetDemoData (D), enterDemo† (seed I) |
| `lessons` | getWorkspace, getCourse, listStudentInsights, assignLearningTask, teacherChat, loadStudentDashboard†, submitQuiz† | saveCourse (U via lessons insert on create), addLesson (I/U), deleteLesson (D), deleteCourse (D), enterDemo† (seed I) |
| `questions` | getWorkspace, getCourse, listStudentInsights†(via insights), teacherChat, loadStudentDashboard† | addQuestion (I), enterDemo† (seed I) |
| `students` | getTeacherOnboarding, listTeacherWorkLog, searchApp, listFrequentStudents, listActivationCodes, recordExamScore, listStudentInsights, getStudentDashboard†, request/verifyEmailLoginCode, getPendingLoginCode, updateStudent, deleteStudent, assignLearningTask, teacherChat, getExamLinkResults, submitPublicRegistration, getPublicRegistration, listSolutionVideos†(join for likes) | createStudent (I), importStudents (I), updateStudent (U), deleteStudent (D), submitPublicRegistration (I), resetDemoData (D), enterDemo† (seed I) |
| `course_enrollments` | listActivationCodes, resolveCourseAccess† (getCourse, redeemActivationCode), listMyEnrollments | redeemActivationCode (I), submitPublicRegistration (I) |
| `course_registration_links` | getRegistrationLink, getPublicRegistration, submitPublicRegistration | createRegistrationLink (I/U), setRegistrationLinkEnabled (U), resetDemoData (D) |
| `bank_lessons` | listQuestionBank, listStudentInsights, saveBankLesson, deleteBankLesson, saveBankQuestion, analyzeQuestionSource†, saveSolutionVideo, listSolutionVideos, addLibraryQuestionToBank, teacherChat | saveBankLesson (I/U), deleteBankLesson (D), saveBankQuestion (U cascade), checkBankConsistency (U), addLibraryQuestionToBank (I/U), resetDemoData (D), enterDemo† (seed I) |
| `bank_questions` | listQuestionBank, listTeacherWorkLog, searchApp, listStudentInsights, saveBankLesson, deleteBankLesson, saveBankQuestion, deleteBankQuestion, checkBankConsistency, generateExam, getGeneratedExam†, submitGeneratedExam, analyzeQuestionSource, addLibraryQuestionToBank, teacherChat | saveBankQuestion (I/U), deleteBankQuestion (D), deleteBankLesson (D cascade), checkBankConsistency (U), addLibraryQuestionToBank (I/U), resetDemoData (D), enterDemo† (seed I) |
| `exam_matrices` | listQuestionBank, listTeacherWorkLog, searchApp, saveBankLesson, deleteBankLesson, saveExamMatrix, deleteExamMatrix, generateExam, teacherChat | saveExamMatrix (I/U), deleteExamMatrix (D), saveBankLesson (U cascade), deleteBankLesson (D cascade), resetDemoData (D), enterDemo† (seed I) |
| `exam_matrix_rows` | listQuestionBank, saveBankLesson, deleteBankLesson, saveExamMatrix, generateExam | saveExamMatrix (I/U/D rows), saveBankLesson (D cascade), deleteBankLesson (D cascade), enterDemo† (seed I) |
| `generated_exams` | listQuestionBank, listTeacherWorkLog, searchApp, listStudentInsights, generateExam, shuffleExamVersions, getExamAnswerKey, deleteGeneratedExam, setExamPublished, listPublishedExams, getGeneratedExam, submitGeneratedExam, exportExamTex/Pdf/Word, assignLearningTask, teacherChat, create/listExamShareLinks, getExamLinkResults†, startExamAttempt†, submit/getExamAttemptResult† | generateExam (I), shuffleExamVersions (I), deleteGeneratedExam (D/U), setExamPublished (U), resetDemoData (D), enterDemo† (seed I) |
| `generated_exam_questions` | listQuestionBank, listPublishedExams, getGeneratedExam, submitGeneratedExam, getPublicExamByToken, deleteGeneratedExam, deleteBankQuestion (D cascade check), shuffleExamVersions, startExamAttempt†, submit/getExamAttemptResult† | generateExam (I), shuffleExamVersions (I), deleteGeneratedExam (D), deleteBankQuestion (D), resetDemoData (D), enterDemo† (seed I) |
| `library_exams` | listExamLibrary, getExamLibraryItem, createExamLibraryItem, updateExamLibraryMeta, saveExamLibraryQuestion, deleteExamLibraryQuestion, setExamLibraryPublished, deleteExamLibraryItem, addLibraryQuestionToBank, resetDemoData (R for ids) | createExamLibraryItem (I), updateExamLibraryMeta (U), saveExamLibraryQuestion (U), deleteExamLibraryQuestion (U), setExamLibraryPublished (U), deleteExamLibraryItem (D), resetDemoData (D) |
| `library_exam_questions` | listExamLibrary, getExamLibraryItem, saveExamLibraryQuestion, deleteExamLibraryQuestion, addLibraryQuestionToBank, resetDemoData (D) | createExamLibraryItem (I), saveExamLibraryQuestion (I/U), deleteExamLibraryQuestion (D), addLibraryQuestionToBank (U), resetDemoData (D) |
| `learning_tasks` | listTeacherWorkLog, searchApp, assignLearningTask, setAssignmentStatus, deleteLearningTask, completeMatchingAssignments† | assignLearningTask (I), setAssignmentStatus (U), deleteLearningTask (D), resetDemoData (D), enterDemo† (seed I) |
| `task_assignments` | assignLearningTask, setAssignmentStatus, deleteGeneratedExam (D cascade), studentCompleteTask, getStudentMissions†, completeMatchingAssignments† | assignLearningTask (I), setAssignmentStatus (U), deleteGeneratedExam (D), deleteLearningTask (D cascade), studentCompleteTask (U), completeMatchingAssignments† (U), enterDemo† (seed I) |
| `solution_videos` | listTeacherWorkLog, searchApp, listStudentInsights, saveSolutionVideo, deleteSolutionVideo, listSolutionVideos, assignLearningTask, getStudentMissions, setVideoMark, recordVideoProgress | saveSolutionVideo (I/U/D), deleteSolutionVideo (D), resetDemoData (D), enterDemo† (seed I) |
| `exam_share_links` | create/list/update/setEnabled/deleteExamShareLink, getPublicExamByToken, startExamAttempt, getExamLinkResults, save/record/submit/getExamAttemptResult† (via loadShareAttemptOwner) | createExamShareLink (I), updateExamShareLink (U), setExamShareLinkEnabled (U), deleteExamShareLink (D) |
| `exam_attempts` | listExamShareLinks, deleteExamShareLink (R for counts), startExamAttempt, getExamLinkResults, save/record/submit/getExamAttemptResult† | startExamAttempt (I), recordTabSwitch (U), submitExamAttempt† (finalizeExamAttempt U), deleteExamShareLink (D cascade? — reads attempts, deletes link only; attempts left orphaned — see §8) |
| `exam_attempt_answers` | saveExamAnswer, submitExamAttempt† (gradeShareAttempt), getExamAttemptResult† | saveExamAnswer (I/U upsert), submitExamAttempt† (read-only; answers already saved) |
| `student_exam_answers` | listStudentInsights | submitGeneratedExam (I), submitExamAttempt† (finalizeExamAttempt I) |
| `exam_scores` | listStudentInsights, loadStudentDashboard† | recordExamScore (I) |
| `quiz_attempts` | listStudentInsights, loadStudentDashboard†, teacherChat | submitQuiz (I) |
| `teacher_chat_messages` | listTeacherChat | teacherChat (I), resetDemoData (D) |
| `teacher_profiles` | getTeacherProfile†, getTeacherOnboarding†, setTeacherAvatar†, uploadTeacherAvatar†, complete/resetTeacherOnboarding† | setTeacherAvatar† (U), uploadTeacherAvatar† (U), completeTeacherOnboarding† (U), resetTeacherOnboarding† (U) |
| `teacher_work_log` | listTeacherWorkLog | logTeacherWork† (I, from ~42 call sites) |
| `teacher_search_history` | searchApp, listTeacherSearchHistory | searchApp (I + D prune), clearTeacherSearchHistory (D) |
| `student_login_codes` | requestEmailLoginCode, verifyEmailLoginCode, getPendingLoginCode | requestEmailLoginCode (I/U sentAt), verifyEmailLoginCode (U attempts/usedAt), markEmailLoginCodeSent (U sentAt), updateStudent (D on email/code change) |
| `student_sessions` | studentBySession† (every S/B student action) | verifyEmailLoginCode (I), updateStudent (D on email/code change) |
| `student_login_events` | listStudentInsights, getStudentMissions | logStudentLogin (I) |

Tables in the brief with **no** direct action touch (only via joins/helpers or
not at all): none — all 28 are covered above. Other tables **not** in the
brief but relevant to Phase 1: `orders`, `settings`, `schools`,
`activationCodes`, `submissionAnalyses`, `analysisFindings`, `bankImages`,
`studentOpenEvents`, `studentVideoMarks`, `studentVideoProgress`,
`videoUploadSessions`, `videoUploadChunks`, all `*_api_keys` / `*_key_attempts` /
`*_settings` (Gemini/Groq/OpenRouter/FreeLLMAPI/GeminiWeb), `geminiWebAttempts`.

## 7. privileged.ts — contracts (mail/OTP, AI) and how to add one

`server/src/privileged.ts` (1,176 lines) exports two things:

```ts
export const Privileged = definePrivilegedContracts({ …14 contracts… });   // line 64
export const PrivilegedHandlers = definePrivilegedHandlers(Privileged, { …14 handlers… }); // line 451
```

**There is no mail/OTP contract.** OTP mail bypasses privileged entirely
(direct `sendLoginCodeEmail` import, §3). The 14 contracts are:

| Contract (line) | Contract timeout | What the handler does | Called from actions.ts |
|---|---|---|---|
| `rasterizePdf` (65) | 120,000 ms | `pdftoppm -png -r 170` + `pdftotext -layout` via `execFile` (1047-1055); max 30 pages | `analyzeQuestionSource` (7742) |
| `callGemini` (88) | 120,000 ms | `fetch` `generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` (627) | `callGeminiOnce` (617) |
| `callGroq` (137) | 120,000 ms | `fetch` `api.groq.com/openai/v1/chat/completions` (690) | `callGroqOnce` (1002) |
| `callOpenRouter` (172) | 120,000 ms | `fetch` `openrouter.ai/api/v1/chat/completions` (759) | `callOpenRouterOnce` (1210) |
| `callFreeLLMAPI` (208) | 120,000 ms | `fetch` `{base}/chat/completions` (846) | `callFreeLLMAPIOnce` (1406) |
| `checkFreeLLMAPIKey` (233) | 30,000 ms | `fetch` `{base}/models` (911) | probe (1500) |
| `callGeminiWebHealth` (258) | 30,000 ms | `fetch` `{base}/health` GET (947) | `callGeminiWebHealthOnce` (1605) |
| `callGeminiWebAsk` (288) | 300,000 ms | `fetch` `{base}/ask` POST with `X-Bridge-Secret` (985) | `callGeminiWebOnce` (1668) |
| `fetchImages` (309) | 120,000 ms | `fetch` URLs (≤24 MB), sniff PNG/JPG/GIF/WEBP, measure px | `exportExamWord` (7595) |
| `svgToPng` (329) | 90,000 ms | SVG → PNG (single) | `exportExamWord` (7615) |
| `svgsToPng` (348) | 120,000 ms | SVG → PNG (batch) | `exportExamWord` (7643) |
| `packageDocx` (370) | 120,000 ms | ZIP/.docx packaging (CRC32, deflate) | `exportExamWord` (7671) |
| `htmlToPdf` (388) | 180,000 ms | HTML → PDF | (defined; no `executePrivileged` call site found in actions.ts) |
| `texToPdf` (407) | 180,000 ms | LaTeX → PDF (`pdflatex`) | `exportExamPdf` (7500) |

Each contract entry is `{ request: z.object(…), response: z.object(…),
timeoutMs? }`; each handler is `async (args) => result` in the second object.
Handlers run **in-process** in standalone (`ctx.ts` `executePrivileged`:
zod-validates args against the contract, calls the handler, zod-validates the
response). Note the per-call `timeoutMs` **field inside the request** of the
AI contracts (e.g. `callGemini` request, privileged.ts:88-137) is separate
from the contract-level `timeoutMs` — the action layer computes a per-attempt
budget (`attemptTimeoutMs`, actions.ts:586-593) and passes it in.

**How to add a new contract (per `AGENTS.md` in this folder, verified
against the files):**

1. Add the entry to the `definePrivilegedContracts({...})` object in
   `server/src/privileged.ts:64` **and** a matching handler in the
   `definePrivilegedHandlers(Privileged, {...})` object at line 451
   (same key name).
2. **Regenerate** `server/.generated/privileged.contract.ts`: copy the
   `definePrivilegedContracts({...})` object **verbatim** from privileged.ts
   into the generated file, changing only the import line to
   `import { definePrivilegedContracts, z } from "../src/standalone/shim";`
   and keeping the first line
   `// Generated by web_artifact_build from server/src/privileged.ts. Do not edit.`
   `actions.ts:2` imports `Privileged` from the **generated** file, not from
   `privileged.ts` — if you skip step 2, the new contract does not exist for
   actions (typecheck error). Verified: the generated file (18,126 bytes) is
   currently an exact copy of the contracts object (diffed 2026-12-02).
3. Call it from actions as `ctx.executePrivileged(Privileged.<name>, {…})`;
   optionally list it in the action's `privileged?: [...]` field (currently
   unused by the standalone dispatcher — no action sets it).

## 8. Phase 1 implications / gaps found (read-only observations, no changes made)

1. **No teacher identity anywhere.** `ctx.viewer` is `{kind:"local",
   isOwner:boolean}` only. The owner cookie maps to a boolean, not a user
   id. Multi-teacher needs a teacher id plumbed through `ownerViewer` →
   `Viewer` → a `requireTeacher(ctx)`-style helper, plus a teachers table
   (none exists; `teacherProfiles` is a single display-profile row per
   `is_demo`, not an account).
2. **Owner-gated actions trust a bare `studentId`.** `recordStudentOpen`
   (4274), `recordExamScore` (6131), `analyzeWorksheetPhoto` (6164),
   `getPendingLoginCode` (6578), `assignLearningTask` (8948) take
   `studentId: z.number()` with no session check — safe today only because
   there is exactly one owner. With N teachers, each of these must verify
   `students.owner_id == actingTeacher` (via `assertStudentScope`-style
   check) or teacher A can read/write teacher B's students.
3. **`demo` is client-supplied and unauthenticated.** `requireOwnerOrDemo`
   trusts `args.demo`. That is intentional for the public demo, but it means
   "scope" today is whatever the client claims. An `owner_id` scope must be
   derived **server-side from the acting teacher**, never from an arg, or the
   same bypass reappears for teacher data.
4. **Student auth has no teacher dimension.** `studentBySession` /
   `studentByCode` return the student row with no owner check; a student's
   token is valid for every action regardless of teacher. After adding
   `students.owner_id`, these helpers are the choke point: resolve the
   student's owner once, then every downstream read (dashboard, enrollments,
   library, attempts) must be filtered to that owner's content — otherwise a
   student of teacher A can open teacher B's published exams/courses via
   `listPublishedExams` / `getGeneratedExam` / `getCourse` (all public,
   no owner filter today).
5. **Orphan risk on delete.** `deleteExamShareLink` (9473) deletes the link
   but leaves its `examAttempts` + `examAttemptAnswers` rows; `deleteStudent`
   (6115) deletes the student but `examScores`/`quizAttempts`/
   `studentExamAnswers`/`courseEnrollments` referencing the id are not
   deleted in the same handler (check FK behaviour before adding
   `owner_id` cascades). `deleteGeneratedExam` (7281) does clean up
   `generatedExamQuestions` + `learningTasks`/`taskAssignments`.
6. **`markEmailLoginCodeSent` (6521) is unauthenticated** (no gate, bare
   `codeId`). Only sets `sentAt`, but worth gating when touching that area.
7. **`getPendingLoginCode` exposes OTPs in clear** (`codePlain`) to the owner
   — by design (teacher fallback when email is slow). With multiple teachers
   this becomes cross-teacher OTP disclosure unless scoped by `owner_id`.
8. **`htmlToPdf` has no caller** in actions.ts (contract + handler exist,
   unused). Dead contract — do not copy it as a pattern for new work without
   checking why it is unused.
9. **Demo data is global, not per-teacher.** `enterDemo`/`resetDemoData`
   seed/delete the single shared `is_demo=1` dataset. A per-teacher demo
   would need `owner_id` on the seed or a separate demo per teacher.
10. **AI keys are global singletons.** `geminiApiKeys`, `groqApiKeys`,
    `openrouterApiKeys`, `freellmapiApiKeys`, `geminiWebSettings` have no
    owner/scope column and are all `requireOwner`. Decide explicitly whether
    Phase 1 shares one key pool (owner only) or per-teacher keys — the
    `aiComplete` chain (`runGeminiChain` etc.) reads the global tables
    directly and would need the same treatment as any other table.
