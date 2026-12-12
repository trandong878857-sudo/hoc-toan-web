# Client inventory — Học Toán Online (standalone) — for multi-teacher Phase 1

Read-only inventory, 2026-12-02. Scope: `client/src/` only (one server-side
fact noted in §2 for the owner cookie name). No source file was modified.
Line numbers are from the files as read today.

## 0. Files and sizes

| File | Lines | Role |
|---|---|---|
| `client/src/App.tsx` | 3487 | Everything: routing, owner login, visitor homepage, student portal, teacher admin shell, onboarding, AI settings, assistant |
| `client/src/QuestionBank.tsx` | 2623 | Teacher bank: lessons/questions/import/consistency/matrices/exams/videos + student `ExamPlayer`/`PublishedExams` |
| `client/src/ExamLink.tsx` | 358 | Public exam page `/thi/<token>` |
| `client/src/api.ts` | 110 | Typed `api` proxy + exam-link types + `examShareUrl()` |
| `client/src/standalone/client-shim.ts` | ~470 | `createActionClient`, `spaceQueryClient`, `SafeAreaTopScrim`, viewer stubs |
| `client/src/main.tsx` | ~40 | Root: `QueryClientProvider` + `ToastProvider` + global `ThemeToggle` bar, renders `<App/>` |

No router library. No `client/src/Teacher*`, `*Admin*`, or `*Register*`
component exists. **There is no "teacher" role/concept in the client other
than the single owner** (see §2.3).

## 1. App.tsx — view routing

`App()` starts at `App.tsx:3240`. There is no URL router: routing is
(1) two early URL-pattern returns, then (2) one `getWorkspace()` query
whose `isOwner` boolean decides owner-vs-visitor, then (3) React state
(`teacherSection`, `learnerCourseId`, Demo state).

### 1.1 Early returns, in order (before `getWorkspace` resolves)

| Order | Condition | Lines | Result |
|---|---|---|---|
| 1 | `?register=<token>` or `#register/<token>` | `App.tsx:3368-3380` (`registerToken` IIFE at 3372-3379; `PublicRegistrationForm` at 352-426) | Public student-registration form for a class; no login, no workspace load |
| 2 | `/thi/<token>` (`parseExamLinkToken`, `ExamLink.tsx:17-24`) | `App.tsx:3380-3384` | `<PublicExamPage token>` only; no homepage, no student portal, no workspace |
| 3 | `workspace.isPending` / error | `App.tsx:3385-3386` | Loading / error shell (with Demo banner if active) |

Pattern to copy for teacher registration: a new early-return branch keyed
on a URL pattern (e.g. `?teacher-register` / `#teacher-register/<token>` or
a path) placed next to the `registerToken` / `examToken` branches, before
the workspace query — exactly how the public student-registration form
works. It needs no session and no workspace.

### 1.2 The `getWorkspace` gate — the single owner/visitor fork

- `App.tsx:3245`: `workspace = useQuery({ queryKey: ["workspace", demo.active ? "demo" : "real"], queryFn: () => api.getWorkspace({}) })`.
- Server returns `{ isOwner: boolean, courses, pendingOrders, paymentInstructions, ... }` (type alias `App.tsx:18`; server sets `isOwner = ctx.viewer?.isOwner === true`, or `true` in Demo — `server/src/actions.ts:3911`).
- `App.tsx:3250`: `teacherScope = Boolean(workspace.data?.isOwner) || (demo.active && demo.role === "teacher")` — gates the prefetch queries for the teacher shell (`listQuestionBank`, `listStudentInsights`, `listSolutionVideos`, `getTeacherOnboarding`, lines 3251-3254).
- `App.tsx:3440`: `if (!data.isOwner) return <VisitorHome .../><OwnerLoginPanel />` — **the whole public side is one branch**; everything after it is the owner-only teacher admin shell.
- `App.tsx:3445`: `storefrontPreview` (`teacherSection === "storefront"`, 3348-3349) re-renders the same `VisitorHome` with `forceStorefront` + a preview bar — proof `VisitorHome` is a single reusable component, not a route.
- `App.tsx:3450`: `if (onboarding.data?.needsOnboarding) return <TeacherOnboarding .../>` — owner-only first-run wizard (profile + classes, `App.tsx:960-1098`, `completeTeacherOnboarding`). This is the closest existing "teacher registration" UI, but it is **owner-only, post-login, and single-teacher**; a public multi-teacher registration must be a new flow, not a reuse of this gate.
- `App.tsx:3452-3468`: `centerContent` switch on `teacherSection`; `App.tsx:3469-3486`: the 3-pane teacher shell (left nav / center / right panel + `<TeacherAssistant/>`).

So a logged-in non-owner teacher has **no branch today**: `isOwner=false`
sends them to the visitor homepage. Phase 1 needs either a new field on
`getWorkspace` (e.g. `isTeacher` / `teacherStatus`) or a separate
`getTeacherWorkspace`-style query, plus a new branch before/after line 3440.

### 1.3 Teacher admin shell — navigation

- Section type: `App.tsx:25` — `TeacherSection = "overview" | "studio" | "bank-lessons" | "bank-questions" | "bank-import" | "bank-consistency" | "bank-videos" | "matrices" | "exams" | "library" | "students" | "catalog" | "storefront" | "ai-settings"`. Persisted in localStorage key `ht-teacher-section` (`App.tsx:3293`, `3307`).
- Nav items: `teacherNavItems()` at `App.tsx:2911-2925` — 9 items: Tổng quan, Khóa học, Học sinh, Ngân hàng câu hỏi, Ma trận & Đề đã tạo, Thư viện đề thi, Xem trang học, Mặt tiền, Cài đặt AI. Rendered as left rail at `App.tsx:3472-3480` (`<nav className="teacher-nav">`); sub-tabs live in the center pane, never in the rail (comment at `App.tsx:3297-3306`).
- Section switching: `pickTeacherSection` / `navigateTeacher` at `App.tsx:3300-3315`; bank sections map to `QuestionBank` tabs via `bankTabForSection` (`App.tsx:31-43`) and the `onTabChange` mapper at `App.tsx:3454`.
- Right panel: `TeacherRightPanel` (`App.tsx:3113`), avatar menu + logout at `App.tsx:2974-3083` and `3155` (logout = `POST /owner/logout`, then invalidate `["workspace"]`).
- Overview: `TeacherOverview` at `App.tsx:2926-2960` (stat cards + quick actions, all navigating via `onNavigate`).

**Insertion point for an owner admin panel (approve/suspend teachers):**
a new `TeacherSection` value + one entry in `teacherNavItems()` (owner-only;
teachers must not see it) + one `centerContent` branch at `App.tsx:3452-3456`.
No new route needed — it follows the existing state-driven pattern.

### 1.4 Public homepage — `VisitorHome` / `Storefront`

- `VisitorHome` at `App.tsx:2724-2750`. If a student is logged in
(`studentCode || sessionToken`, line 2739) it renders **only**
`<StudentPortal/>`; otherwise it renders, top to bottom:
  1. `<Storefront/>` (`App.tsx:2521-2550`) — hero (`storefront-hero`, lines 2524-2537), "Mua khóa học bằng mã kích hoạt — 4 bước" (`storefront-how`, 2538-2549), `<Catalog/>` of published courses (2510-2519).
  2. `<RegistrationEntry/>` (`App.tsx:2552-2571`) — "Đăng ký vào lớp" by class code.
  3. `<StudentPortal/>` (`App.tsx:1637`) — the student login gate (see §2.2).
- `OwnerLoginPanel` is rendered **after** `VisitorHome` in the non-owner
branch (`App.tsx:3440`), i.e. at the very bottom of the public page.

**Insertion point for public "Đăng ký làm giáo viên":** the `Storefront`
hero (`App.tsx:2521-2550`, esp. the hero block 2524-2537) is the natural
spot — e.g. a secondary button next to the hero copy, and/or a link in the
`RegistrationEntry` area. The hero currently has **no buttons at all**
(only text + 3 feature cards), so a CTA there is a pure addition. A
secondary, lower-friction spot is next to the collapsed owner-login button
(`OwnerLoginPanel`, §2.1). Do **not** put it inside `StudentPortal` — that
component is hidden entirely once a student logs in (`VisitorHome:2739-2741`).

Note: there is currently **no visible "enter Demo" button** in `App.tsx`
(grep finds only `DemoBanner`/`DemoChooser`/`readDemoState`/`writeDemoState`
and the role switcher); Demo is entered via persisted localStorage state,
not via a homepage CTA. So a teacher-registration CTA cannot copy a Demo
entry pattern — use the hero or the owner-login area instead.

### 1.5 Student portal (for contrast)

`StudentPortal` at `App.tsx:1637-1914`. Left rail = level-1 sections only
(`overview, missions, exams, videos, library, courses`, nav built at
~1770-1800); section persisted as `ht-student-section` (1677, 1682).
Login gate at `App.tsx:1725` (email+OTP or access code; see §2.2). Once
logged in it never shows the storefront again (`VisitorHome:2739`).

## 2. api.ts + client-shim — transport and sessions

### 2.1 Action transport

- `client/src/standalone/client-shim.ts`: `createActionClient()` builds a
`Proxy`; any property access becomes `POST /actions` with JSON body
`{ action, args, actionCallId }`, header `x-request-id` (shim ~lines
`createActionClient` / `callAction`). Endpoint is root-absolute
`"/actions"` (`DEFAULT_ENDPOINT`, with a comment explaining `./actions`
breaks under `/thi/<token>`).
- `client/src/api.ts:1-11`: `createActionClient<typeof Actions>()` typed
directly from `server/src/actions.ts` — no codegen; changing a server
contract is a client compile error.
- `api.ts:26-63`: `api` is a `Proxy` over the raw client that injects
`demo: true` into args whenever Demo is active. Demo flag source of truth
is module state `demoActiveMemory` (`setDemoScopeActive`, `api.ts:28-35`),
with `localStorage["ht-demo-active"]` only as a reload hint
(`api.ts:36-43`, long comment at 12-24).
- All calls go through React Query (`spaceQueryClient`, shim; `retry:
shouldRetryAction`, 30 s `staleTime`, no refetch-on-focus). Query keys
that matter: `["workspace", ...]`, `["question-bank"]`,
`["student-insights"]`, `["student-dashboard", accessCode]`,
`["student-dashboard-session", sessionToken]`, `["exam-share-links", examId]`.
- Retries: permanent statuses 400/401/403/404/409/413/415/422 are never
retried (`PERMANENT_ACTION_STATUSES`, shim).

### 2.2 Sessions — owner vs student (asymmetric, and this is the key fact)

| | Owner (teacher today) | Student |
|---|---|---|
| Mechanism | **HttpOnly cookie** `ht-owner-session` (server `server/src/standalone/owner.ts:25`, `OWNER_COOKIE_NAME`; set on `POST /owner/login`, cleared on `POST /owner/logout`) | **Token string passed explicitly as an action arg** (`sessionToken`) |
| Client storage | **None.** The client never reads/writes any token. Login is `fetch("/owner/login", { method: "POST", credentials: "same-origin", body: { password } })` (`App.tsx:2634-2642`); logout is `fetch("/owner/logout", { method: "POST", credentials: "same-origin" })` (`App.tsx:3155`). After login the client just invalidates `["workspace"]` and `getWorkspace().isOwner` flips to `true`. | **React state only, in-memory.** `App.tsx:3363`: `const [studentSession, setStudentSession] = useState("")`; passed down as props (`StudentPortal`, `LearnerCourse`, `Quiz`, `ExamPlayer`…) and sent as `{ sessionToken }` in every student action. **Not persisted** — a page reload logs the student out (only the access-code path is re-derivable, and even that is held in state, not localStorage). `ExamLink.tsx` keeps its own separate `useState("")` sessionToken (line ~114) — also in-memory only. |
| First-time setup | `POST /owner/setup` (`App.tsx:2673-2680`) — one-time password set when no password exists; 409 if already set | n/a |
| Fallback login | None (password only) | Access code (`getStudentDashboard({ accessCode })`, `App.tsx:1700-1710`) |

**Implication for teacher login (email+OTP, separate session):** do NOT
copy the owner pattern (cookie + password) and do NOT copy the student
pattern blindly (in-memory token is lost on reload — acceptable for a
2-hour exam, poor for a teacher who expects to stay logged in). The
teacher session needs an explicit decision: either a second HttpOnly
cookie (e.g. `ht-teacher-session`, mirroring `owner.ts`, with the server
distinguishing owner vs teacher when resolving `ctx.viewer`), or a
persisted token (localStorage, mirroring how `ht-teacher-section` /
`ht-demo-*` are persisted). Whichever is chosen, the client must also
distinguish the two sessions in `getWorkspace` (or a new query) so the
`!data.isOwner` branch at `App.tsx:3440` can route a logged-in teacher to
the teacher shell instead of the visitor homepage. Note the OTP actions
already exist and are reusable as-is: `requestEmailLoginCode` /
`verifyEmailLoginCode` (used identically by `StudentPortal` at
`App.tsx:1700-1723` and by `ExamLink.tsx:126-151`) — but they currently
resolve to a **student** identity, so teacher OTP needs either new actions
or a role parameter; do not reuse them unchanged.

### 2.3 "Teacher" strings in the client — what exists, what doesn't

- `teacher` in client code almost always means **the single owner**:
  `TeacherSection`, `TeacherSummary`, `TeacherOverview`, `TeacherOnboarding`,
  `TeacherAssistant`, `teacherNavItems`, `getTeacherProfile`,
  `getTeacherOnboarding`, `completeTeacherOnboarding`, `teacher-work-log`,
  `teacher-avatar`, `teacherChat`. There is **no `teacherId`, `ownerId`,
  `role`, or multi-teacher scoping** anywhere in `client/src` (grep for
  `teacher|Teacher` in `App.tsx`/`api.ts`/`ExamLink.tsx`/`QuestionBank.tsx`
  returns only the single-owner usages above).
- `owner` appears only as: `isOwner` (workspace gate), `OwnerLoginPanel`,
  `/owner/login|/owner/setup|/owner/logout` fetches, and the "owner" label
  in login copy. No owner-id is ever sent by the client.
- `student` is the only other identity: `accessCode` (6-char class code)
  and `sessionToken` (OTP login), plus `StudentPortal`/`StudentInsights`.
- The `demo` scope (`demo: true` arg injection, `api.ts:26-63`) is the only
  existing per-scope data partitioning in the client; teacher scoping will
  be a second, server-enforced partition with no client precedent.
- `TeacherOnboarding` (`App.tsx:960-1098`) already collects exactly the
  fields a teacher-registration form would need — full name, contact email,
  school, department, phone, classes (presets `Lớp 10/11/12, Ôn thi tốt
  nghiệp THPT, Ôn thi đại học, Ôn thi V-ACT` + custom, lines 957-958) —
  and validates email with `TEACHER_EMAIL_RE` (958). It is owner-only and
  post-login, but its **form fields, validation, and step layout are the
  template** for the public registration form (steps at 1010: welcome →
  basic info → classes → students).

## 3. ExamLink.tsx — public exam page flow (10 lines)

1. `parseExamLinkToken()` (`ExamLink.tsx:17-24`): token from
   `location.pathname` `/thi/<token>`; `App.tsx:3383-3384` renders
   `<PublicExamPage>` before any workspace load.
2. `getPublicExamByToken({ token })` (line ~99): gates on
   `found` / `enabled` / `windowOpen` / `hasPassword` (error screens ~294-300).
3. Optional exam password step (`hasPassword`, ~302): password collected
   locally, verified server-side at start.
4. Student login by email+OTP — **reuses the student portal's 3
   mutations**: `requestEmailLoginCode` → `verifyEmailLoginCode`
   (lines ~126-151), 6-digit code, 60 s resend cooldown, 20-min validity;
   token kept in component `useState` (`sessionToken`, ~114), never persisted.
5. `startExamAttempt({ token, password?, sessionToken })` (~183-205):
   returns `attemptId`, `deadlineAt`, shuffled `questions`, `savedAnswers`;
   already-submitted → reopens result via `getExamAttemptResult`.
6. Countdown from server `deadlineAt`, 1 s tick (~225-238); expiry auto-submits
   once (`autoSubmittedRef`, ~240-248).
7. Tab-switch monitoring via `visibilitychange` → `recordTabSwitch`
   (~250-274); server decides auto-submit.
8. Autosave per answer, ~800 ms debounce → `saveExamAnswer`
   (`attemptId, bankQuestionId, selectedValue, sessionToken`, ~277-300).
9. Submit (waits ≤3 s for pending saves) → `submitExamAttempt`
   (~207-222); result shown per teacher's `resultVisibility`/`showAnswers`
   settings (~310-345).
10. All times are epoch ms; scores are /1000 scale (`fmtScore`, ~48-50).

Reusable for teacher login: the OTP form pattern (email → code → verify,
cooldown, `delivery: "queued" | "unavailable"` handling) at lines ~126-151
and the parallel `StudentPortal` copy at `App.tsx:1700-1723` — copy the
**UI pattern**, not the actions (see §2.2).

## 4. QuestionBank.tsx — teacher panel: what it calls, where publish lives

### 4.1 Structure

- `BankTab = "lessons" | "questions" | "import" | "consistency" | "matrices" | "exams" | "videos"` (`QuestionBank.tsx:2571`).
- `QuestionBank({ controlledTab, onTabChange, variant })` at 2573-2623:
  `variant="bank"` → 5 tabs (Câu hỏi / Danh mục bài học / Nhập từ nguồn /
  Kiểm tra tính nhất quán / Kho video); `variant="examHub"` → 2 tabs
  (Ma trận / Đề đã tạo). The parent (`App.tsx:3454`) controls the tab and
  maps it back to a `TeacherSection`, so the bank has **no own routing**.
- Shared shell query (single source for counts + lists):
  `listQuestionBank({ search: "", limit: 0, offset: 0 })` (2587; also
  prefetched by `App.tsx:3251` under key `["question-bank"]`). Questions
  paginate separately via `useInfiniteQuery` (2592, `PAGE_SIZE` pages).
- Sub-components: `LessonLibrary` 629, `QuestionLibrary` 797,
  `ImportQuestions` 952, `ConsistencyPanel` 753, `MatrixForm` 1339,
  `MatrixCard` 1614, `Matrices` 1638, `ExamCard` 1714, `Exams` 2114,
  `SolutionVideos` 2241, `ExamPlayer` 1644, `PublishedExams` 2615
  (student-facing list of open exams).

### 4.2 Actions the teacher panel calls (grouped)

| Area | Actions |
|---|---|
| Bank lists | `listQuestionBank` (2587, 2592, 770), `checkBankConsistency` (758) |
| Questions | `saveBankQuestion` (525, 719, 2492), `deleteBankQuestion` (717), `uploadBankImage` (569) |
| Lessons | `saveBankLesson` (667, 672), `deleteBankLesson` (680) |
| Matrices | `saveExamMatrix` (1482, 1502), `deleteExamMatrix` (1632), `generateExam` (1619) |
| Exams | `getGeneratedExam` (1646), `submitGeneratedExam` (1649, student path), `setExamPublished` (1725), `shuffleExamVersions` (1775), `deleteGeneratedExam` (1780), `getExamAnswerKey` (1724), `exportExamPdf` (1733), `exportExamTex` (1732), `exportExamWord` (1746-1751) |
| **Share links** | `listExamShareLinks` (2023), `createExamShareLink` (2033), `updateExamShareLink` (2056), `setExamShareLinkEnabled` (2062), `deleteExamShareLink` (2067), `getExamLinkResults` (2007) |
| Import / AI | `analyzeQuestionSource` (1055, 1080) |
| Videos | `listSolutionVideos` (2243, 2278, 2377), `saveSolutionVideo` (2197), `deleteSolutionVideo` (2246), `recordVideoProgress` / `setVideoMark` / `getMyVideoMarks` (2280-2389, student paths) |
| Student lists (teacher side, in `App.tsx` not here) | `listStudentInsights`, `createStudent`, `updateStudent`, `deleteStudent`, `importStudents`, `exportStudents`, `assignLearningTask`, `listPublishedExams`, `getPendingLoginCode`, `logStudentLogin` |

**Every one of these actions today is owner-gated server-side**
(`ctx.viewer?.isOwner`, `server/src/actions.ts:17`) **with no teacher
parameter** — Phase 1 must decide per action whether it becomes
owner-or-teacher (scoped by the caller's teacher id) or stays owner-only.
The client sends no scope identifier today; the server derives scope from
the session (cookie) or the `demo` flag. A teacher session must therefore
carry the teacher identity server-side, exactly as the owner cookie does —
the client cannot be trusted to pass `teacherId` in args.

### 4.3 "Xuất bản link thi" button

- `ExamCard` (`QuestionBank.tsx:1714`), inside the `Exams` list
  (`2114`, rendered under the `exams` tab of the `examHub` variant):
  - Line **1790**: `<button … onClick={() => setShowShareLinks(v => !v)}>{showShareLinks ? "Ẩn link thi" : "Xuất bản link thi"}</button>` — a toggle, next to "Mở cho học sinh" (`setExamPublished`, 1725) and "Trộn mã đề".
  - Line **1834**: `{showShareLinks ? <ExamShareLinksPanel exam={exam} /> : null}`.
  - `ExamShareLinksPanel` (2021-2112): lists links (`listExamShareLinks`,
    2023), per-link enable/disable/delete (2062, 2067), edit config
    (2056), results (`ShareLinkResults` → `getExamLinkResults`, 2006-2007),
    create form (`ShareLinkConfigForm`, 1975; submit → `createExamShareLink`,
    2033, label "Tạo link thi", 2107). Link URL built by `examShareUrl(token)`
    (`api.ts:105-107`): `${origin}/thi/${token}`.
- Note the two different "publish" concepts, easy to confuse: (a)
  `setExamPublished` — opens the exam **inside** the student portal
  (`PublishedExams`, 2615); (b) share links — public `/thi/<token>` page
  for anyone with the link. Both live on the same `ExamCard`.

## 5. Insertion points for Phase 1 (recommendation)

### 5.1 Public "Đăng ký làm giáo viên" (registration)

1. **Best: `Storefront` hero** — `App.tsx:2524-2537` (`storefront-hero`).
   Add a secondary CTA (e.g. "Bạn là giáo viên? Đăng ký mở lớp trên nền
   tảng") linking to the new public form. The hero has no buttons today,
   so nothing competes with it; it is visible to every non-logged-in
   visitor and to the owner in storefront preview.
2. **Form itself: new early-return branch in `App()`**, next to
   `registerToken` (`App.tsx:3368-3380`) — e.g. `?teacher-register` or a
   dedicated path — rendering a new public component (model it on
   `PublicRegistrationForm`, 352-426, for the no-login public-form pattern
   and on `TeacherOnboarding`, 960-1098, for the fields/validation).
   Do not gate it on `getWorkspace`; do not reuse `TeacherOnboarding`
   directly (owner-only, post-login, creates owner data).
3. Secondary link: next to the collapsed owner-login button in
   `OwnerLoginPanel` (`App.tsx:2710-2711`, "Đăng nhập giáo viên") — e.g.
   "Chưa có tài khoản? Đăng ký làm giáo viên".

### 5.2 Teacher login (email+OTP, separate session)

1. **Best: extend `OwnerLoginPanel`** (`App.tsx:2612-2722`) — it is already
   the collapsed "Đăng nhập giáo viên" entry at the bottom of the public
   page, already owns the show/hide + password-eye patterns, and already
   ends with a `["workspace"]` invalidate that flips the view. Add a
   mode/tab inside it ("Chủ sở hữu (mật khẩu)" / "Giáo viên (email + mã
   OTP)") reusing the OTP UI pattern from `StudentPortal` (`App.tsx:1700-1723`)
   or `ExamLink.tsx:126-151` — but calling **new teacher OTP actions**,
   not the student ones.
2. Alternative: a second collapsed panel next to `OwnerLoginPanel` in the
   `!data.isOwner` branch (`App.tsx:3440`). More code, same placement;
   prefer the tabbed single panel unless the owner wants the two logins
   visually separated.
3. **Do not** put teacher login inside `StudentPortal` (it disappears once
   a student logs in, `VisitorHome:2739-2741`) and do not reuse the owner
   password flow (teachers must not share the owner password; the owner
   password is a single bcrypt hash in `server/config/owner.json`).
4. Session decision required (server-side, but the client shape follows
   it): mirror the owner cookie (`ht-owner-session`) with a second
   HttpOnly cookie, or persist a teacher token in localStorage. Either way
   the client needs a new `getWorkspace`-level signal (e.g. `isTeacher` /
   `teacherStatus: "pending" | "approved" | "suspended"`) so `App.tsx:3440`
   can route an approved teacher into the teacher shell and a
   pending/suspended teacher to a status screen instead of the visitor
   homepage.

### 5.3 Owner admin panel (approve/suspend teachers)

- New `TeacherSection` value (e.g. `"teachers"`) + one item in
  `teacherNavItems()` (`App.tsx:2911-2925`) + one `centerContent` branch
  (`App.tsx:3452-3456`). Render it **only when the session is the owner**
  (hide the nav item for teacher sessions — the nav list is built from
  `TeacherSummary` today, so it will need the session role passed in).
  The panel itself is a new component following the `InsightsView`
  (`App.tsx:1224`) list-and-detail pattern; its actions are new
  (`listTeachers`, `setTeacherStatus`, …) — none exist yet.

### 5.4 Teacher panel scoping (what "only sees their own" touches)

- The teacher shell is entered through exactly one gate
  (`App.tsx:3440` + `teacherScope` at 3250). If the server scopes
  `getWorkspace`, `listQuestionBank`, `listStudentInsights`,
  `listSolutionVideos`, and `listExamShareLinks`/`getExamLinkResults` by
  the teacher session, the **existing client needs no per-screen
  filtering** — the same components render a smaller dataset. That is the
  lowest-risk approach: scope server-side, keep the client identical for
  owner and teacher except (a) hiding owner-only nav items/sections
  (admin panel, AI settings, storefront settings) and (b) the new
  `isTeacher` routing branch.
- Watch out: `TeacherAssistant`, `AiSettingsView`, and the Demo flows all
  assume the single owner; decide explicitly whether teachers get them
  (recommendation: hide AI settings from teachers in Phase 1; assistant
  and Demo need a product decision, not just code).

## 6. Caveats / open questions for the implementer

- No client-side route exists for anything teacher-admin; all teacher
  navigation is `TeacherSection` state + localStorage. A teacher login
  that lands on a URL (e.g. shared link) cannot deep-link to a section
  today.
- Student `sessionToken` is lost on reload (in-memory state,
  `App.tsx:3363`); if teacher login copies this, teachers will be logged
  out on every refresh — decide persistence deliberately.
- `getWorkspace` is the only identity query; it currently returns a single
  boolean `isOwner`. Adding teacher identity here (or a parallel query)
  is the smallest change that unlocks all three Phase 1 surfaces.
- Demo (`demo: true` arg injection, `api.ts:26-63`) and the owner cookie
  are the only two scoping mechanisms in the codebase; teacher scoping is
  a third one and must be designed server-side first — the client cannot
  add it by passing an id in args.
- `TeacherOnboarding`'s `needsOnboarding` gate (`App.tsx:3450`) fires for
  the owner when the profile is incomplete; a teacher session must not
  trip it (or teachers will be forced through the owner's onboarding).
