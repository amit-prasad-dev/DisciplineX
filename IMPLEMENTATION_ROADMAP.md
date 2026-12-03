# Implementation Roadmap — DisciplineX

Build and verify one phase at a time. Do not ask an AI coding agent to implement the entire roadmap in one prompt.

## Phase 0 — Documentation and decisions
- Review all project Markdown documents.
- Resolve open product decisions.
- Confirm naming, folder structure, and scope.
- Commit documentation.

**Exit criteria:** Requirements and business rules are internally consistent.

## Phase 1 — Project foundation
- Create React + Vite JavaScript project.
- Configure Tailwind CSS.
- Add React Router and Lucide React.
- Establish source structure.
- Add theme context and semantic theme tokens.
- Add responsive application shell and placeholder routes.

**Exit criteria:** App runs, routes work, theme switches, production build succeeds.

## Phase 2 — Dashboard UI with temporary local mock data
- Build stat cards, today's checklist layout, weekly overview, and empty states.
- Clearly label mock data in development.
- Do not present mock statistics as real user records.

**Exit criteria:** Responsive dashboard is visually consistent in both themes.

## Phase 3 — Habit management
- Build create, edit, and archive/restore UI.
- Add frequency and target configuration.
- Add validation and reusable habit components.
- Store habits in memory only during Phase 3 (no persistence; Firestore integration comes in Phase 5).
- Support controlled MVP categories (`Learning`, `Fitness`, `Personal`, `Health`), Monday-first weekday keys (`mon`–`sun`), display-only `targetTimeLabel` for `boolean`-target habits, and effective-dated versions on schedule/target edits.

**Exit criteria:** Habit CRUD UI and validation work.

## Phase 4 — Firebase foundation and authentication
- Stay on the free Firebase Spark plan (no Blaze plan, no Cloud Functions, no Identity Platform upgrade).
- Step 4.1: Create Firebase project, create the Firestore database in **PRODUCTION (locked)** mode (not test mode), configure `VITE_FIREBASE_*` and `VITE_OWNER_UID` placeholders in `.env.example` + real values in gitignored `.env.local`, add `.firebase/` to `.gitignore` when Firebase CLI files appear, and initialize Firebase once.
- Step 4.2: Enable Google sign-in only (`signInWithPopup`; no email/password, password reset, or email-verification UI).
- Step 4.3: Add auth context/service, auth state handling, dedicated `/sign-in` route gating all app routes (including Phase 2's Dashboard sample view), sign-in/sign-out UI, UX-only `VITE_OWNER_UID` check showing `"This account doesn't have access yet"` + `"Sign out"` for non-allowlisted accounts, and clear in-memory habits on sign-out (habits stay memory-only and Phase 4 adds no Firestore reads or writes from the app).
- Step 4.4: Requires `firebase-tools` (Firebase CLI) for rules deploy and local emulator (`firebase.json` and `.firebaserc` may be committed; project ID is not a secret). Bootstrap order: sign in once with Google, copy the owner UID from Firebase Console > Authentication > Users, put it in `firestore.rules` and `.env.local` as `VITE_OWNER_UID` (until then, even the owner sees the `"This account doesn't have access yet"` screen, which is expected). Deploy `firestore.rules` (enforcing `request.auth.uid == uid`, temporary owner UID allowlist, and default deny) solely to lock the database, and add local Firestore emulator rules tests using `@firebase/rules-unit-testing` under a separate `npm run test:rules` script (check the required Java version in current Firebase docs at that time so plain `npm test` never requires Java or the emulator).

**Exit criteria:** Google sign-in/sign-out and route protection work, non-allowlisted accounts see `"This account doesn't have access yet"` without loading data, sign-out clears in-memory habits, and Firestore rules deny unauthenticated, non-allowlisted, and cross-user access.

## Phase 5 — Firestore integration
- Step 5.0: Record Phase 5 product and architecture decisions in the project docs.
- Step 5.1: Check whether a newer `firebase` `13.x` version resolves the `@grpc/grpc-js` advisory (`npm audit --omit=dev`; `firebase` `13.4.0` is current and `@grpc/grpc-js` remains present in `node_modules` as a transitive dependency flagged by `npm audit`). Add one shared Firestore accessor in `src/services/firebase/` (default memory cache only, no persistent local cache), create pure habit document mapping (`schemaVersion: 1`, no stored `id` field inside the doc, client ISO 8601 audit strings `createdAt`/`updatedAt`) and `src/services/habits/` (`doc(collection(...)).id`, `getDocs` sorted by `createdAt` ascending then `id`, atomic full-doc `setDoc`), add unit tests, and verify after the first Firestore import that `dist/assets/*.js` has no match for `grpc-js|@grpc|http2` (noting the word `"grpc"` alone matches Firestore's own browser code as a known false positive; re-run this check at every release and whenever `firebase` is updated).
- Step 5.2: Update `firestore.rules` with validation for `profile` and `habits` (`schemaVersion == 1`, allowed keys only with no `id` on habits, types, string limits, `category`/`status` enums, date-key format, `1 <= versions.size() <= 400` noting rules cannot iterate list elements, immutable `createdAt`, unchanged ownership) and deny habit/profile deletion (by omitting `allow delete` so default deny blocks deletes; dev cleanup via Firebase Console only). Update `tests/rules/firestore.rules.test.js` to valid schemas plus delete-denial tests, run `npm run test:rules` and `npm run check:rules`, and deploy rules before the app writes to Firestore.
- Step 5.3: Replace the Phase 3 in-memory backing of `HabitsProvider` with async Firestore persistence (`Promise`-returning actions via `habitsController.js`; load once on entering `ownerSignedIn` via `getDocs`; enforce the `100`-habit app-side cap in `createHabitInList`; validate before write and update state only after confirmation; ignore late responses after sign-out/unmount; show `LoadingState` with `"Still loading… check your connection."` after 10s and Retry on error without auto-cancelling; load valid habits plus a persistent neutral notice listing IDs only for malformed docs without overwriting/auto-fixing them; show `"Couldn't confirm the last save. Reload the page to see what was saved."` in the `unconfirmed` `role="alert"` banner with `"Reload page"` and inline in the form error summary on unconfirmed saves, or `"Couldn't save your change. Nothing was saved — please try again."` on definite failures, and show a dismissible `role="alert"` banner on `HabitsPage` with pending buttons disabled).
- Step 5.4: Remove `src/features/dashboard/mockData.js`, `<SampleDataBanner />`, and the Dashboard preview switcher; show today's local date (`DEFAULT_TIME_ZONE` `'Asia/Kolkata'`) and real active habits scheduled today (name, category, and target only via `isHabitScheduledOn`, with no completion/pending/missed states, percentages, or streaks), show `"—"` with `"Becomes available with daily tracking."` / `"Becomes available with challenges."` on the four placeholder cards, and wire real loading, error, `EmptyState` (`"No habits yet"`), and `"You have no active habits."` states.
- Step 5.5: Add `src/services/profile/` and `ProfileProvider` (`users/{uid}/profile/main` storing `schemaVersion: 1`, `timeZone` default `"Asia/Kolkata"`, `createdAt`, and `updatedAt` only; no email/PII; theme stays in `localStorage`; `ensureProfile` checks `getDoc` first and runs `runTransaction` only when missing with one retry on `permission-denied` or `aborted`), read-only Settings time-zone display, and unit tests.
- Step 5.6: Close out Phase 5 (audit, `npm run lint`, `npm test`, `npm run test:rules`, `npm run check:rules`, `npm run build` + `dist/` no-gRPC check, docs sync, `CHANGELOG.md`).

**Exit criteria:** Profile and habit documents (`schemaVersion: 1`) persist across reloads (`createdAt` asc / `id` asc), `createHabitInList` enforces the `100`-habit cap, failed/slow saves preserve typed input and ignore late post-sign-out/unmount results, malformed docs are reported by ID only without failing valid habits or auto-modifying data, Dashboard shows real scheduled active habits without fabricated statistics, `firestore.rules` validates `profile`/`habits` and denies habit deletion (tested and deployed before app writes), and `dist/assets/*.js` has no match for `grpc-js|@grpc|http2`.

## Phase 6 — Daily tracking and history
- Step 6.0: Record Phase 6 product and architecture decisions in the project docs.
- Step 6.1: Add pure `dailyTracking` domain logic and unit tests (one shared `deriveHabitDailyState` returning `Completed | Missed | Pending | Upcoming | Not scheduled` from stored `completed` with local midnight close and no grace period in `DEFAULT_TIME_ZONE` `'Asia/Kolkata'`; `Not scheduled` when unscheduled today after an earlier log; archived habits excluded; `startDate..todayKey` / `endDate` editability guards; numeric `0..100000` validation and `2`-decimal rounding helper; add `<= 100000` upper bound to `habitValidation.js` `targetValue`; `"N of M"` count helper; `addDaysToDateKey`; malformed-log isolation).
- Step 6.2: Add pure `dailyLogDocument.js` (`schemaVersion: 1`, `{date}_{habitId}`, `habitId` `^[A-Za-z0-9]{1,128}$`, `completed`, `value`, `nameSnapshot`, target snapshots, ISO 8601 `createdAt`/`updatedAt`), injected `dailyLogsService` (`where('date', '==', dateKey)` query, atomic `setDoc` without merge, no `deleteDoc`); update `firestore.rules` with habit `targetValue <= 100000` and `dailyLogs` validation + delete denial (`no allow delete`); replace the Phase 5 `dailyLogs` allow-delete emulator test with delete-denial + `dailyLogs` schema tests; run `npm run test:rules` and `npm run check:rules`, and deploy rules (`npm run deploy:rules`) before any app write.
- Step 6.3: Add framework-free `dailyLogsController` (per-date cache, single-flight saves, last-write-wins `setDoc`, `now = max(now, existing.updatedAt)`, `10s` slow-load, `15s` save timeout -> `unconfirmed`, shares `habitsController`'s unconfirmed-save message while aligning `firestoreErrors.js` `NETWORK_SAVE_MESSAGE` remains a Phase 7 note, `permission-denied` reload prompt + date cache eviction, late response cancellation) + `DailyLogsProvider` / `useDailyLogs` in `ownerSignedIn`, with controller unit tests.
- Step 6.4: Build `DailyTrackerPage` (prev/next/`"Today"`/date picker without midnight auto-advance, `"N of M completed"` header, active habits only, boolean checkbox with `"Mark <name> as completed"` + live region announcement, numeric input `0..100000` step `0.01` + Save button, `Completed` / neutral `Missed` / `Pending` / view-only `Upcoming` text + icon badges, `numeric <-> boolean` transition handling, loading/empty/error/invalid-doc/unconfirmed states).
- Step 6.5: Update Dashboard (read-only: `"Today's progress"` shows `"N of M completed so far today"` or `"No habits scheduled today"` when active habits exist with none scheduled today, no percentage; `ScheduledTodayCard` shows `Completed`/`Pending` text + icon; if today's logs fail to load, still list scheduled habits with `"—"` on progress + neutral Retry; streaks, weekly overview, and challenge cards stay `"—"` until Phase 7).
- Step 6.6: Close out Phase 6 (audit, accessibility check, review Phase 5 `Known leftovers`, `npm run lint`, `npm test`, `npm run test:rules`, `npm run check:rules`, `npm run build` + `dist/` no-gRPC check, docs sync, `CHANGELOG.md`).

**Exit criteria:** Date-specific `dailyLogs` (`schemaVersion: 1`, `{date}_{habitId}`) persist across reloads and never delete on uncheck; `Completed`, `Missed`, `Pending`, `Upcoming`, and `Not scheduled` are derived by one pure function with local midnight closing; Daily Tracker supports permitted past/today logging and view-only future dates without archived habits; Dashboard shows read-only `"N of M completed so far today"` and today's habit states without percentages/streaks; `firestore.rules` enforces habit `targetValue <= 100000` and `dailyLogs` validation + delete denial (tested and deployed before app writes).

## Phase 7 — Streaks, calendar, and challenge
- Step 7.0: Record Phase 7 product and architecture decisions in the project docs (docs only).
- Step 7.1: Add `archivePeriods` (`{ from, to }`, capped at `50`; required on Phase 7+ habit writes via `hasAll`, legacy pre-Phase-7 docs normalized to `[]` only in the legacy-read path and written on next save; same-day archive then restore removes the open entry; unconditional `from = todayKey`) to habit domain logic and `habitDocument.js` mapping, add `archivePeriods` validation (list `<= 50`, first/last items) to `firestore.rules` + emulator tests, run `npm run test:rules` / `npm run check:rules`, and deploy rules before app code writes `archivePeriods`.
- Step 7.2: Replace per-date `dailyLogs` queries with a single session `getDocs` collection load into one shared `dailyLogsController` cache (saves update the same cache; per-date queries removed), updating `DailyTrackerPage`, `DashboardPage`, and hooks to read from the shared cache.
- Step 7.3: Add pure, framework-free per-habit stats (`currentStreak`, `longestStreak`, `completionRate` with 1-decimal trimmed rounding, `—` rate / `0` streaks on zero closed eligible days, archived habits included for eligible dates, current streak counting today if completed without breaking on pending) in `src/features/stats/` with full `BUSINESS_RULES.md` edge-case unit tests.
- Step 7.4: Build Calendar (`CalendarPage`): Monday-first month grid with neutral text + icon aggregate day states (`All completed`, `Some completed`, `None completed`, `Pending`, `Upcoming`, `No habits scheduled`; partial numeric never `Some completed`), view-only day habit list (including eligible archived habits labeled `"Archived habit"`), and `"Open in Daily Tracker"` link (no editing in Calendar).
- Step 7.5: Add pure challenge domain rules/validation (presets `30..120` or custom `1..365`, start date `todayKey..todayKey+365`, `1..20` linked active habits, `50`-challenge cap, `{ type: 'allDays' }` / `{ type: 'minPercent', percent: 50..100 }`, stored `'active' | 'abandoned'` + derived states including `'no eligible days'`, extensions up to `730` total `durationDays` and `50` `extensionHistory` entries), `challengeDocument.js`, `challengesService.js`, and `challengesServiceInstance.js`; add full `challenges` schema/immutability/abandoned-freeze validation + delete denial (`no allow delete`, `durationDays` `1..730`, `endDate >= startDate` without date arithmetic) to `firestore.rules` + emulator tests, run `npm run test:rules` / `npm run check:rules`, and deploy rules before app code writes `challenges`.
- Step 7.6: Add `challengesController`, `ChallengesProvider`/`useChallenges` in `ownerSignedIn`, and Challenges UI (`ChallengesPage`: create, view derived state & progress, extend, abandon without delete).
- Step 7.7: Wire Dashboard `Streaks` (active habits only), `Weekly overview` (current Monday–Sunday aggregate states), and `Active challenge` (in-progress earliest `endDate`, else upcoming earliest `startDate`, else `"—"` + `"Create a challenge"`) cards plus one shared Dashboard logs `Retry` banner when history fails to load (keeping `Scheduled today` without badges while loading/failed; analytics charts/trends stay in Phase 8).
- Step 7.8: Close out Phase 7 (audit, accessibility & responsive check, `npm run lint`, `npm test`, `npm run test:rules`, `npm run check:rules`, `npm run build` + `dist/` no-gRPC check, docs sync, `CHANGELOG.md`).

**Exit criteria:** `dailyLogs` loads once per session (~1,800 reads/session at 5 habits/day within Spark limits); `archivePeriods` and `challenges` rules are tested and deployed before app writes; all streak, completion-rate, `archivePeriods`, calendar, and challenge rules and edge cases in `BUSINESS_RULES.md` pass; Calendar is view-only; Challenges support creation, derived states without early outcomes, extension up to 730 days, and abandon-only; Dashboard displays real read-only `Streaks`, `Weekly overview`, and `Active challenge` cards alongside one shared logs-error Retry banner.

**Phase 7 close-out status:** Automated verification (`npm run lint`, `npm test`, `npm run check:rules`, `npm run test:rules`, `npm run build` + `dist/` no-gRPC check) has been completed on the Phase 7 codebase, while confirming the Console Rules tab matches the local `firestore.rules` (last deployed at Steps 7.1 and 7.5; no rules change since) and Section 5 manual UI/network browser checks in [TESTING_STRATEGY.md](TESTING_STRATEGY.md) remain pending before Phase 7 can be considered verified in production.

## Phase 8 — Analytics (In progress)
- Step 8.0: Record Phase 8 product, analytics, and architecture decisions in the project docs and resolve the open streak and challenge wording items (docs only).
- Step 8.1: Add pure, SDK-free analytics calculation functions in `src/features/stats/` with unit tests (`7 days`, `30 days`, `90 days`, `All time` ranges clamped so each habit starts no earlier than `startDate`; scheduled eligible closed days only excluding not-scheduled days, `archivePeriods`, future dates, and still-pending `todayKey`; Monday-first weekly overall completion trend buckets; per-habit completion rate; weekday pattern; numeric value trend for habits with a numeric target; fewer than `7` days `"not enough data yet"` detection).
- Step 8.2: Install `recharts`, lazy-load `/analytics` (`React.lazy` + `Suspense`) so `recharts` stays out of the main bundle, and build the `AnalyticsPage` shell and range selector reading solely from the shared `dailyLogs` cache and `habits` with no new Firestore reads.
- Step 8.3: Build the overall completion trend chart (Monday-first weekly buckets) using Recharts with theme-aware colors, non-color-only cues, and a text summary or small table.
- Step 8.4: Build the per-habit completion rate and weekday pattern charts with theme-aware colors, non-color-only cues, and text summaries or small tables.
- Step 8.5: Build the numeric value trend chart (for numeric-target habits) and empty states (`< 7 days` `"Not enough data yet"` message instead of a chart; out-of-scope: heatmap, export, sharing).
- Step 8.6: Close out Phase 8 (audit, accessibility, theme & responsive checks, `npm run lint`, `npm test`, `npm run build` verifying `recharts` split out of the main bundle + `dist/` no-gRPC check, docs sync, `CHANGELOG.md`).

**Exit criteria:** Pure analytics functions in `src/features/stats/` are unit-tested and reconcile with the shared single-load `dailyLogs` cache (zero new Firestore reads, no stored aggregates); `/analytics` is lazy-loaded with `recharts` outside the main chunk; all four MVP charts render with text summaries/tables and theme-aware non-color encoding, showing `"Not enough data yet"` when fewer than 7 days of data exist.

## Phase 9 — Future modules
- Study tracker.
- Fitness tracker.
- Journal.
Implement only after the core tracker is stable.

## Phase 10 — Hardening and deployment
- Accessibility review.
- Responsive testing.
- Security Rules tests.
- Production build and error review.
- Review bundle size (consider route-level code splitting).
- Firebase Hosting deployment.
- Add deployed domain(s) to Firebase Auth Authorized Domains (`localhost` is allowed by default).
- Restrict the Firebase web API key to the app's domains in the Google Cloud Console.
- Verify actual Firestore usage and current plan limits.

## Workflow for every phase

1. Read the relevant Markdown requirements.
2. Ask the coding agent for only the current phase/task.
3. Review changed files and understand the implementation.
4. Run lint/tests/build as applicable.
5. Fix issues before continuing.
6. Commit a working checkpoint to Git.
