# Testing Strategy — DisciplineX

## 1. Testing goals

Verify that:
- UI behavior is reliable across screen sizes and themes.
- Habit records persist correctly.
- Historical records remain stable.
- Streak and completion calculations are accurate.
- Firestore access is restricted to the owner.

## 2. Unit tests

Prioritize pure functions:
- Local date-key generation.
- Habit schedule evaluation.
- Derived daily state resolution (`Completed`, `Missed`, `Pending`, `Upcoming`, `Not scheduled`), midnight closing with no grace period, and `Not scheduled` handling when a habit with an existing log is unscheduled today.
- `archivePeriods` `[from, to)` eligibility exclusion (same-day collapse, `50`-entry block, unconditional `from = todayKey`, legacy empty fallback), Monday-first Calendar grid & aggregate day states (`All completed`, `Some completed`, `None completed`, `Pending`, `Upcoming`, `No habits scheduled`, partial numeric never `Some completed`, view-only `"Archived habit"` entries), and Challenge lifecycle/evaluation/extension rules.
- Daily log editability (`startDate..todayKey`, `endDate`, archived/future blocking), `0..100000` numeric bounds and `2`-decimal rounding, `"N of M"` count summaries, and snapshot rules (`nameSnapshot` fixed on create, target snapshots refreshed per write).
- Daily completion rate and Phase 8 Analytics calculations in `src/features/stats/` (`7 days`, `30 days`, `90 days`, `All time` ranges starting no earlier than each habit's `startDate`; exclusion of not-scheduled days, `archivePeriods`, future dates, and still-pending `todayKey`; Monday-first weekly overall completion trend buckets; per-habit completion rate; weekday pattern; numeric target value trend; fewer than `7` days `"not enough data yet"` threshold).
- Current streak and longest streak (first completed scheduled day gives a streak of `1`; still-pending `todayKey` never breaks a streak and adds only once completed).
- Challenge end-date calculation.
- Challenge progress calculation.

Include edge cases from `BUSINESS_RULES.md`.

## 3. Component tests

The project currently has no DOM/component test runner (no `jsdom` or Testing Library); UI interaction checks for Daily Tracker, Dashboard, Habit forms, theme switching, Calendar, Challenges, and Analytics are verified via the Section 5 manual test checklist.

## 4. Service/integration tests

Where practical, use Firebase Emulator Suite (via a separate `npm run test:rules` script using `@firebase/rules-unit-testing` and `vitest.rules.config.js` so plain `npm test` — configured in `vite.config.js` to exclude `tests/rules/**` — does not require Java or the emulator; requires Java JDK 11+ baseline, or Java 21+ for current Cloud Firestore emulator releases — re-check the current Firebase docs when installing) for:
- Authentication-dependent operations.
- Pure Firestore document mapping, malformed-document isolation, 100-habit cap, Dashboard scheduling/progress/state helpers, single-load `dailyLogs` history cache, pure `stats`, `calendar`, & `analytics` helpers, lazy-route error handling, and `challenges` mapping/service/controller unit tests (`habitDocument.test.js`, `habitsService.test.js`, `firestoreErrors.test.js`, `habitsController.test.js`, `habitsViewState.test.js`, `scheduledHabits.test.js`, `todayProgress.test.js`, `dashboardCardsView.test.js`, `profileDocument.test.js`, `profileService.test.js`, `profileController.test.js`, `dailyState.test.js`, `dailyLogOperations.test.js`, `dailyTrackerView.test.js`, `dailyLogDocument.test.js`, `dailyLogsService.test.js`, `dailyLogsController.test.js`, `date.test.js`, `habitStats.test.js`, `dayAggregate.test.js`, `weekOverview.test.js`, `analyticsStats.test.js`, `analyticsView.test.js`, `analyticsChartData.test.js`, `lazyRouteError.test.js`, `calendarModel.test.js`, `calendarView.test.js`, `challengeDocument.test.js`, `challengesService.test.js`, `challengeOperations.test.js`, `challengeView.test.js`, `challengesController.test.js`).
- Firestore reads and writes.
- Security Rules tests (`profile/main`-only, `habits` including `archivePeriods`, `dailyLogs`, and Phase 7 `challenges` schema validation, `schemaVersion == 1`, boundary `at limit` / `limit + 1` checks, app-generated fixtures verified against `habitToDocument`/`documentToHabit`, `profileToDocument`/`documentToProfile`, `dailyLogToDocument`/`documentToDailyLog`, and `challengeToDocument`/`documentToChallenge`, `1 <= versions.size() <= 400`, `archivePeriods <= 50`, `1 <= linkedHabitIds.size() <= 20`, `extensionHistory <= 50`, `{date}_{habitId}` doc ID matching, monotonic `updatedAt`/immutable `createdAt`/`nameSnapshot`/immutable challenge field update checks, abandoned challenge freeze, and habit/profile/dailyLog/challenge deletion denial).
- Invalid document rejection.
- Non-allowlisted UID rejection (temporary MVP owner allowlist).
- Cross-user access denial.

Do not rely only on UI hiding to prove data security.

## 5. Manual test checklist

- [ ] App loads on desktop and mobile.
- [ ] Light, dark, and system themes work.
- [ ] Habit can be created, edited, and archived.
- [ ] Habits and profile persist after reload (`createdAt` asc / `id` asc order), and failed offline saves keep typed input with a neutral error.
- [ ] Dashboard shows `"Today's progress"` (`"N of M completed so far today"` or `"No habits scheduled today"`), `"Scheduled today"` (`Completed`/`Pending`, read-only), `"Streaks"` (active habits only), `"Weekly overview"` (Monday–Sunday aggregate day states), and `"Active challenge"` (or neutral `"—"` with `"Create a challenge"`), with one shared logs `Retry` banner on load failure.
- [ ] Calendar shows the Monday-first month grid with aggregate day states (text + icon), view-only day details (marking eligible archived habits as `"Archived habit"`), and `"Open in Daily Tracker"`; Challenges supports creation, derived lifecycle states (`upcoming`, `in progress`, `succeeded`, `not succeeded`, `no eligible days`), `Extend` shown on active and ended non-abandoned challenges (up to 730 days, recorded in `extensionHistory`; never on abandoned challenges), and abandon without deleting.
- [ ] Analytics (`/analytics`) lazy-loads with an error boundary for a failed chunk load (bundle size measured before and after adding `recharts`), reuses the single-load `dailyLogs` cache with zero extra Firestore reads, switches cleanly across `7 days`, `30 days`, `90 days`, and `All time`, renders the 4 MVP Recharts charts where each chart is paired with a data table using theme-aware colors (meaning never depends on color alone), and shows `"Not enough data yet"` when fewer than 7 days of data exist.
- [ ] Daily Tracker supports date navigation (prev/next/`"Today"`/picker), boolean checkbox toggles, numeric value (`0..100000`, `2` decimals) + Save, view-only `"Upcoming"` future dates, and neutral `"Missed"` styling without showing archived habits.
- [ ] Habit completion persists after reload.
- [ ] Completion can be corrected.
- [ ] Past dates show correct records.
- [ ] Archived habit history remains available.
- [ ] Streak handles non-scheduled days correctly.
- [ ] Future dates are not counted as missed.
- [ ] Challenge extension preserves previous progress.
- [ ] Unauthenticated users cannot access private data.
- [ ] Signed-in non-allowlisted accounts see `"This account doesn't have access yet"` and are denied by Firestore rules.
- [ ] Signing out clears in-memory habits before the next sign-in.
- [ ] One user cannot access another user's data.
- [ ] Production build succeeds.

## 6. Release checks

Before each milestone:
1. Run lint (`npm run lint` via `oxlint`).
2. Run relevant tests (`npm test` via `vitest run`).
3. When Security Rules change, run `npm run check:rules` and `npm run test:rules`.
4. Run production build (`npm run build` via `vite build`).
5. Review browser console.
6. Review changed files and Git diff.
7. Record known limitations.
