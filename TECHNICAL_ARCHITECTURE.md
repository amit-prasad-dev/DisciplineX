# Technical Architecture — DisciplineX

## 1. Overview

DisciplineX is a React single-page application using Firebase client SDKs. In the initial architecture, Firebase Authentication identifies the user and Cloud Firestore stores user-owned application data.

```text
Browser
  |
  v
React + Vite application
  |-- React Router
  |-- UI components
  |-- domain/business logic
  |-- data/service layer
  |
  v
Firebase Web SDK
  |-- Firebase Authentication
  |-- Cloud Firestore
  |
  v
Firebase project
```

Do not treat frontend route protection as database security. Firestore Security Rules are mandatory.

## 2. Frontend stack

- React + Vite + JavaScript
- Tailwind CSS v4 (`@tailwindcss/vite`, configured in `src/index.css` without `tailwind.config.js`)
- React Router
- Lucide React
- Vitest (unit testing) and oxlint (linting)
- Recharts (`^3.11.3`; Phase 8 Analytics, lazy-loaded on `/analytics` with an error boundary for a failed chunk load, and bundle size measured before and after adding the chart library)
- Firebase JavaScript SDK

Use versions compatible with one another and record the installed versions in `package.json` and the lockfile.
In Phase 5, `firebase` `^13.4.0` was verified current (`13.4.0`), `@grpc/grpc-js` remains present in `node_modules` as a transitive dependency flagged by `npm audit --omit=dev` and is absent from the production bundle (no match for `grpc-js|@grpc|http2` in `dist/assets/*.js`; the word `"grpc"` alone matches Firestore's own browser code and is a known false positive; re-run this check at every release and whenever `firebase` is updated). The Phase 5 production JS bundle measured `941.44 kB` (`gzip: 280.68 kB`, up from `458.19 kB` before Firestore); in Phase 6, `firebase` `13.4.0` remains current (`npm audit --omit=dev` flags 4 high-severity advisories on `@grpc/grpc-js <=1.13.5`), `dist/assets/*.js` remains clean of `grpc-js|@grpc|http2`, and the production JS bundle measures `983.34 kB` (`gzip: 290.37 kB`). In Phase 7, `firebase` `13.4.0` remains current (`npm audit --omit=dev` flags 4 high-severity advisories on `@grpc/grpc-js <=1.13.5`), `dist/assets/*.js` remains clean of `grpc-js|@grpc|http2`, and the production JS bundle measures `1,064.10 kB` (`gzip: 307.03 kB`; Vite emits its `> 500 kB` chunk-size warning, with route-level code splitting recommended as a future optimization). In Phase 8, `recharts` (`^3.11.3`) was added without new advisories (`npm audit --omit=dev` reports `5` high-severity advisories across `2` packages: `2` advisories on `@grpc/grpc-js <=1.13.5` and `3` advisories on `websocket-driver <=0.8.2` via `firebase@13.4.0` -> `@firebase/database@1.1.6` -> `faye-websocket@0.11.4`, with Phase 7's `"4"` reflecting four affected packages for the two `@grpc/grpc-js` advisories; `dist/assets/*.js` remains clean of both `grpc-js|@grpc|http2` and `websocket-driver`); Step 8.2 (lazy `/analytics` route before `recharts`) measured main JS `1,067.96 kB` (`gzip: 308.44 kB`) and lazy `AnalyticsPage` `29.01 kB` (`gzip: 6.79 kB`), while Step 8.3 (with `recharts`) measures main JS `1,068.31 kB` (`gzip: 308.58 kB`), `AnalyticsPage` `36.12 kB` (`gzip: 8.67 kB`), `AnalyticsCharts` `33.77 kB` (`gzip: 10.63 kB`), `NumericTrendChart` `29.74 kB` (`gzip: 8.83 kB`), shared Recharts core chunk (`ChartTooltip-*.js`) `397.14 kB` (`gzip: 113.30 kB`), and CSS `28.95 kB` (`gzip: 6.18 kB`), with `"recharts"` absent from the main chunk and `AnalyticsPage` chunk.

## 3. Suggested source structure

```text
src/
  app/
    App.jsx
    NotFoundPage.jsx
    router.jsx
  assets/
  components/
    common/
      EmptyState.jsx
      ErrorState.jsx
      LazyRouteBoundary.jsx            # Phase 8 route/chart error boundary
      LoadingState.jsx
      lazyRouteError.js                # Phase 8
    layout/
    habits/
    calendar/
    challenges/
  features/
    auth/
      authController.js
      authGate.js
      authLogic.js
      ConfigErrorPage.jsx
      NoAccessPage.jsx
      SignInPage.jsx
    dashboard/
      DashboardPage.jsx
      dashboardCardsView.js            # Phase 7
      scheduledHabits.js
      todayProgress.js
      components/
        ActiveChallengeCard.jsx        # Phase 7
        DashboardPlaceholderCard.jsx   # Phase 5–6 leftover
        ScheduledTodayCard.jsx
        StreaksCard.jsx                # Phase 7
        TodaysProgressCard.jsx
        WeeklyOverviewCard.jsx         # Phase 7
    habits/
      EditHabitPage.jsx
      HabitsPage.jsx
      NewHabitPage.jsx
      habitConstants.js
      habitDisplay.js
      habitFormUtils.js
      habitOperations.js
      habitSchedule.js
      habitStoreLogic.js
      habitValidation.js
      habitsController.js
      habitsViewState.js
      components/
        HabitCard.jsx
        HabitForm.jsx
        HabitsStatusBlocks.jsx
    profile/
      profileController.js
    dailyTracking/
      DailyTrackerPage.jsx             # Phase 6
      dailyConstants.js                # Phase 6
      dailyLogOperations.js            # Phase 6
      dailyLogsController.js           # Phase 6 (updated Phase 7 shared cache)
      dailyState.js                    # Phase 6
      dailyTrackerView.js              # Phase 6
      components/
        DailyHabitRow.jsx              # Phase 6
        DateSelector.jsx               # Phase 6
    shared/
      dayAggregateStyles.js            # Phase 7 shared day-aggregate style/icon map
    stats/                             # Phase 7–8 (pure streak, day aggregate, weekly overview & analytics calculations)
      analyticsChartData.js            # Phase 8
      analyticsStats.js                # Phase 8
      analyticsView.js                 # Phase 8
      dayAggregate.js
      habitStats.js
      weekOverview.js
    calendar/
      CalendarPage.jsx                 # Phase 7
      calendarModel.js                 # Phase 7
      calendarView.js                  # Phase 7
      components/
        CalendarDayDetailPanel.jsx     # Phase 7
        CalendarGrid.jsx               # Phase 7
        CalendarLegend.jsx             # Phase 7
        CalendarMonthNav.jsx           # Phase 7
    challenges/
      ChallengesPage.jsx               # Phase 7
      NewChallengePage.jsx             # Phase 7
      challengeConstants.js            # Phase 7
      challengeOperations.js           # Phase 7
      challengeView.js                 # Phase 7
      challengesController.js          # Phase 7
      components/
        ChallengeCard.jsx              # Phase 7
        ChallengeForm.jsx              # Phase 7
    analytics/                         # Phase 8 (lazy-loaded AnalyticsPage, summary cards, tables & lazy Recharts views)
      AnalyticsPage.jsx
      components/
        AnalyticsCharts.jsx
        AnalyticsRangeSelector.jsx
        AnalyticsSummarySection.jsx
        NumericTrendsSection.jsx
        PerHabitRatesTable.jsx
        WeekdayPatternTable.jsx
        WeeklyTrendTable.jsx
        charts/
          ChartFigure.jsx
          ChartTooltip.jsx
          NumericTrendChart.jsx
          PerHabitChart.jsx
          WeekdayPatternChart.jsx
          WeeklyTrendChart.jsx
    settings/
      SettingsPage.jsx
  context/
    AuthContext.jsx
    ChallengesContext.jsx  # async Firestore-backed store (Phase 7)
    DailyLogsContext.jsx   # async shared-history Firestore store (Phase 7)
    HabitsContext.jsx   # async Firestore-backed store (Phase 5)
    ProfileContext.jsx
    ThemeContext.jsx
    authContext.js
    challengesContext.js   # Phase 7
    dailyLogsContext.js    # Phase 6
    habitsContext.js
    profileContext.js
    themeContext.js
  hooks/
    useAuth.js
    useChallenges.js       # Phase 7
    useDailyLogs.js        # Phase 6
    useHabits.js
    useProfile.js
    useTheme.js
    useTodayKey.js
  services/
    firebase/
      firebaseApp.js
      firebaseAuth.js
      firebaseConfig.js
      firestoreDb.js
      firestoreErrors.js
      ownerConfig.js
    habits/
      habitDocument.js
      habitsService.js
      habitsServiceInstance.js
    profile/
      profileDocument.js
      profileService.js
      profileServiceInstance.js
    dailyLogs/
      dailyLogDocument.js              # Phase 6
      dailyLogsService.js              # Phase 6
      dailyLogsServiceInstance.js      # Phase 6
    challenges/
      challengeDocument.js             # Phase 7
      challengesService.js             # Phase 7
      challengesServiceInstance.js     # Phase 7
  utils/
  styles/
  main.jsx
tests/
  rules/
    firestore.rules.test.js   # excluded from default npm test via vite.config.js
```

The structure may be adjusted as the project grows. Avoid creating empty folders for features that are not yet being built.

Current application routes: `/sign-in` (outside `AppShell`), `/` (Dashboard), `/habits` (My Habits), `/habits/new` (New habit), `/habits/:habitId/edit` (Edit habit), `/daily-tracker`, `/calendar`, `/challenges`, `/challenges/new`, `/analytics`, `/settings`, and `*` (Not found).

## 4. Separation of responsibilities

- Pages compose feature components.
- Components render UI and emit user actions.
- Hooks manage reusable UI state and subscriptions.
- Service modules perform Firebase reads and writes.
- Utility/domain modules calculate dates, streaks, and completion rates.
- Firebase configuration is initialized in one place.
- Firestore access uses one shared accessor (`src/services/firebase/firestoreDb.js`) configured with Firestore's default memory cache (no persistent local cache) and contains no business rules in service modules; services map between pure SDK-free domain objects and Firestore documents (`id` set from `docSnap.id` on read, not stored inside the document).
- Do not put Firestore queries directly into many unrelated components.

## 4b. Async habits & profile contract (Phase 5)

- On entering `ownerSignedIn`, `ensureProfile` reads `users/{uid}/profile/main` with `getDoc` first; only when missing does it run `runTransaction` (re-reading inside the transaction and creating only if still missing; on `permission-denied` or `aborted`, retrying the transaction once). Existing valid or invalid profiles are never overwritten; invalid profiles render a neutral notice on `SettingsPage`.
- `HabitsProvider` loads `users/{uid}/habits` once via `getDocs` (no `onSnapshot` listeners), ordered by `createdAt` ascending with ties broken by `id`.
- Initial loading renders `LoadingState`; after 10 seconds (`slowLoadMs = 10000`) `"Still loading… check your connection."` appears; errors show a neutral message with a `Retry` button, and requests are never cancelled automatically.
- Malformed stored habit documents do not fail the whole load and are never overwritten or auto-fixed; valid habits load alongside a persistent neutral notice (`"1 saved habit couldn't be read and is hidden."` / `"N saved habits couldn't be read and are hidden."`) listing document IDs only.
- Habit store actions (`createHabit`, `updateHabit`, `updateHabitDetails`, `updateHabitScheduleOrTarget`, `updateHabitDates`, `archiveHabit`, `restoreHabit`) return `Promise`s, validate synchronously through the domain layer first (including the app-side `100`-habit limit in `createHabitInList`), write the full habit document atomically with `setDoc` (no `merge`), and update React state only after the write succeeds (no optimistic updates).
- Saves use a 15-second confirmation timer (`saveTimeoutMs = 15000`); timeouts or ambiguous failures transition the controller to `unconfirmed` (`"Couldn't confirm the last save. Reload the page to see what was saved."`) and show a `role="alert"` banner with a `"Reload page"` button while blocking further saves, whereas definite local/server rejections keep the store `ready` (`"Couldn't save your change. Nothing was saved — please try again."`). Failed or unconfirmed form saves leave typed form inputs intact with an inline error summary, and archive/restore failures show a dismissible `role="alert"` banner on `HabitsPage` with pending buttons disabled.
- Late async results arriving after sign-out or unmount are ignored and never mutate React state.

## 4c. Async daily logs contract (updated Phase 7)

- `DailyLogsProvider` mounts inside `ownerSignedIn` and binds a framework-free `dailyLogsController` via `useSyncExternalStore`.
- The entire `users/{uid}/dailyLogs` collection is loaded **once per session** via a single `getDocs` query (no `onSnapshot` listeners and no per-date queries) into one shared in-memory cache (`logsByDate` / date-keyed lookup). Daily Tracker, Dashboard, Calendar, pure `stats`, and challenges all read from this shared cache without extra Firestore reads.
- History loading shows `LoadingState` with the unchanged `10s` slow-load note (`"Still loading… check your connection."`) and `Retry` on failure without auto-cancelling. Malformed `dailyLogs` documents are isolated without overwriting them or failing valid logs, surfacing document IDs only. On Dashboard while history is `loading` or `loadError`, `Scheduled today` still lists habit names without state badges, the four log-dependent cards (`Today's progress`, `Streaks`, `Weekly overview`, `Active challenge`) show `"Loading…"` or `"—"`, and **one shared Dashboard banner offers `Retry`** (not one Retry per card). Dashboard `Streaks` and `Weekly overview` evaluate `active` habits only, while Calendar and Challenges include `archived` habits for their eligible `archivePeriods` dates.
- Writes (`saveDailyLog`) validate synchronously through pure domain rules (`startDate <= date <= todayKey`, `<= endDate`, active habit scheduled and not inside an `archivePeriods` `[from, to)` gap on `date`, `value` in `0..100000` rounded to `2` decimals), return `{ ok: true, log, changed: false }` without writing when the log is unchanged, otherwise compute `now` as the larger of the current time and the existing log's `updatedAt`, build the full payload (`schemaVersion: 1`, `{date}_{habitId}`, fixed `nameSnapshot` on create, refreshed target snapshots from the effective version on `date`), and write atomically with `setDoc` (no transactions, no `merge`, no `deleteDoc`). Successful writes update the shared in-memory history cache directly (last-write-wins across tabs).
- Saves reuse the Phase 5 controller pattern: single-flight save lock, `15s` save timeout -> `unconfirmed` (`"Couldn't confirm the last save. Reload the page to see what was saved."`) with `"Reload page"` alert, definite failures keeping the store `ready`, `permission-denied` on log writes showing `"Couldn't save your change. If this page is open in another tab, reload and try again."` while reloading the shared history cache, and late responses ignored after sign-out or unmount.

## 4d. Async challenges contract (Phase 7)

- `ChallengesProvider` mounts inside `ownerSignedIn` and binds a framework-free `challengesController` via `useSyncExternalStore`, loading `users/{uid}/challenges` once per session via `getDocs` (no `onSnapshot`).
- Challenge actions (`createChallenge`, `extendChallenge`, `abandonChallenge`) enforce the `50`-challenge cap and pure domain rules synchronously, write full documents atomically with `setDoc` (no `merge`, no `deleteDoc`), reuse the `10s` slow-load / `15s` save timeout -> `unconfirmed` / single-flight lock / late-response-cancellation guarantees from Sections 4b–4c, and update React state only after confirmation.

## 4e. Analytics contract (Phase 8)

- **Data source:** Analytics reuses the single-load `dailyLogs` session cache (`DailyLogsProvider`) and loaded `habits` (`HabitsProvider`) from Phase 7. It performs zero additional Firestore reads and stores no aggregate documents.
- **Pure computation:** All Analytics series and summaries live in pure, unit-tested, React-free and Firebase-free functions in `src/features/stats/` (`analyticsStats.js` via single-pass `computeAnalyticsReport`, plus `analyticsView.js` and `analyticsChartData.js`) covering `7 days`, `30 days`, `90 days` (`[todayKey - N, todayKey - 1]`), and `All time` (clamped to the earliest eligible closed date and each habit's `startDate`..`endDate`). Analytics always excludes `todayKey` (even if completed today), not-scheduled days, `archivePeriods`, and future dates; checks `hasEnoughData` (`closedDaysInRange >= 7 && eligibleCount > 0`) to gate overall summary and charts while keeping the per-habit completion table visible (active habits plus archived habits with eligible closed days in range, showing `"—"` in archived streak columns); emits Monday-first weekly buckets only when they contain closed days; and tracks per-`(habit, targetUnit)` numeric trends over at most the latest `90` closed days for days whose effective version is `'numeric'` and whose saved log has a non-null value.
- **UI & bundle boundary:** The `/analytics` route (`AnalyticsPage.jsx`) is lazy-loaded inside `LazyRouteBoundary` (resetting on route change, keeping `AppShell` visible), and `AnalyticsCharts.jsx` / `NumericTrendChart.jsx` load lazily behind their own chart boundary (`"Charts couldn't load. The data tables below still work."`), keeping `recharts` out of both the main bundle and `AnalyticsPage` chunk (the shared Recharts core splits into the `ChartTooltip-*.js` chunk). Chart components under `src/features/analytics/` render pure outputs (`<figure>` + visible plain-language summary + decorative `aria-hidden` SVG with `accessibilityLayer={false}` + `"Jump to the data table"` anchor targeting the paired scroll-region table), use CSS semantic tokens and patterns/markers so meaning never depends on color alone, and follow display conventions capping the Weekly bar chart to the latest `26` weeks (the table lists all weeks) and showing inline bar value labels only when a chart has `12` or fewer bars.

## 5. Firebase configuration

Use environment variables for Firebase web-app configuration, for example `VITE_FIREBASE_API_KEY` and other required `VITE_FIREBASE_*` values.

Important: Because this GitHub repository is public and Vite environment variables are included in the client bundle, Firebase web configuration (`VITE_FIREBASE_*`) is public by design and is not a secret. Security comes from Authentication and Firestore Security Rules. Never commit `.env` or `.env.local` files, personal email addresses, service-account keys, or any private keys, and add `.firebase/` to `.gitignore` when Firebase CLI files appear. `firebase.json` and `.firebaserc` may be committed (the project ID is not a secret).

Commit an `.env.example` containing placeholder values only. Add real `.env` files (`.env`, `.env.local`, `.env.*`) to `.gitignore`.

## 6. Authentication and data access

Although the first audience is one person, enable Firebase Authentication before connecting private Firestore data. Phase 4 adds sign-in/sign-out, a dedicated `/sign-in` route gating all app routes, and `firestore.rules`; Phases 5–7 connect `profile`, `habits`, `dailyLogs`, and `challenges` to Cloud Firestore with no offline support and Firestore's default memory cache (no persistent local cache). Nothing is persisted on disk after sign-out; the SDK's in-memory cache lives only for the page session (acceptable for the MVP because only the owner can sign in and security rules deny everyone else). For a future public multi-user release, terminate the Firestore instance or reload the page on sign-out.

The MVP uses **Google sign-in only** (`signInWithPopup`). Email/password sign-in, password reset, email-verification screens, Cloud Functions, and Identity Platform upgrades (blocking functions) are out of MVP scope. For client-side UX, the app compares the signed-in user's UID with `VITE_OWNER_UID` from `.env.local` (UX-only; `firestore.rules` is the real security boundary) and shows a neutral `"This account doesn't have access yet"` screen with a `"Sign out"` button (loading no data) when non-allowlisted. Public multi-user access can be enabled later after removing the temporary personal-use UID allowlist and reviewing onboarding and abuse controls.

## 7. Data ownership

Store user data beneath `users/{uid}/...`. Every read and write must be scoped to the authenticated user's UID. Security Rules must verify `request.auth.uid == uid`, restrict access to the allowlisted owner Firebase UID (obtained from the Firebase Console after the first Google sign-in), and default-deny everywhere else. Note that the allowlisted UID in `firestore.rules` must be updated if that owner user account is ever deleted and re-created, and this temporary personal-use allowlist must be removed or replaced before any public multi-user release.

## 8. Date and time handling

- Store a user's IANA time-zone identifier in their profile (for example, `Asia/Kolkata`).
- Store daily record IDs using a local date key in `YYYY-MM-DD` format.
- Store `createdAt` and `updatedAt` audit fields as client-generated ISO 8601 strings (not Firestore `Timestamp` or `serverTimestamp`); they are audit fields only and are never used in business rules.
- Do not derive a user's local day by blindly calling `toISOString().slice(0, 10)`, because UTC can differ from local date.
- Centralize date conversion and test midnight/time-zone boundaries.

## 9. Cost and performance

- Prefer queries scoped to the current user and required date range.
- Avoid subscribing to large collections when a small date range is sufficient.
- In Phase 7, `dailyLogs` loads once per session via a single `getDocs` read into one shared in-memory cache (no composite index; per-date queries are removed), and Phase 8 Analytics reuses this same cache with zero additional Firestore reads. Estimate: 5 habits logged daily produces ~1,800 documents per year (~1,800 reads per full page load), well within the free Spark plan allowance of 50,000 reads per day. Revisit with date-bounded / `{date}_{habitId}` prefix-range queries when total logs approach ~5,000 (~2.5 years at 5 habits/day), and verify real read usage in Phase 10.
- Paginate history where needed.
- Avoid duplicate reads caused by component remounts.
- Review Firestore usage and pricing before enabling paid features.
- Do not assume the free tier is unlimited; check current Firebase plan limits before deployment.
- Stay on the free Firebase Spark plan. Do not upgrade to Blaze or attach a billing card unless a required feature forces it and only after explicit owner approval.

## 10. Future expansion

When public multi-user support is introduced:
- Remove or replace the temporary personal-use owner UID allowlist in Firestore Security Rules.
- Terminate the Firestore instance or reload the page on sign-out so the SDK's in-memory cache does not outlive a user session.
- Enable controlled registration.
- Add account recovery and verification as needed.
- Review Firestore rules and indexes.
- Add data export/deletion workflows.
- Consider Cloud Functions only when trusted server-side logic is genuinely required (out of MVP scope on the Spark plan).
