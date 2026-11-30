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
- Daily log editability (`startDate..todayKey`, `endDate`, archived/future blocking), `0..100000` numeric bounds and `2`-decimal rounding, `"N of M"` count summaries, and snapshot rules (`nameSnapshot` fixed on create, target snapshots refreshed per write).
- Daily completion rate.
- Current streak.
- Longest streak.
- Challenge end-date calculation.
- Challenge progress calculation.

Include edge cases from `BUSINESS_RULES.md`.

## 3. Component tests

The project currently has no DOM/component test runner (no `jsdom` or Testing Library); UI interaction checks for Daily Tracker, Dashboard, Habit forms, theme switching, Calendar, and Challenges are verified via the Section 5 manual test checklist.

## 4. Service/integration tests

Where practical, use Firebase Emulator Suite (via a separate `npm run test:rules` script using `@firebase/rules-unit-testing` and `vitest.rules.config.js` so plain `npm test` — configured in `vite.config.js` to exclude `tests/rules/**` — does not require Java or the emulator; requires Java JDK 11+ baseline, or Java 21+ for current Cloud Firestore emulator releases — re-check the current Firebase docs when installing) for:
- Authentication-dependent operations.
- Pure Firestore document mapping, malformed-document isolation, 100-habit cap, Dashboard scheduling/progress/state helpers, per-date `dailyLogs` queries (`where('date', '==', dateKey)`) & caching, and async controller/service unit tests (`habitDocument.test.js`, `habitsService.test.js`, `firestoreErrors.test.js`, `habitsController.test.js`, `habitsViewState.test.js`, `scheduledHabits.test.js`, `todayProgress.test.js`, `profileDocument.test.js`, `profileService.test.js`, `profileController.test.js`, `dailyState.test.js`, `dailyLogOperations.test.js`, `dailyTrackerView.test.js`, `dailyLogDocument.test.js`, `dailyLogsService.test.js`, `dailyLogsController.test.js`).
- Firestore reads and writes.
- Security Rules tests (`profile/main`-only, `habits`, and Phase 6 `dailyLogs` schema validation, `schemaVersion == 1`, boundary `at limit` / `limit + 1` checks synced from `HABIT_FIELD_LIMITS` plus `0..100000` numeric bounds and `habitId` pattern, app-generated fixtures verified against `habitToDocument`/`documentToHabit`, `profileToDocument`/`documentToProfile`, and `dailyLogToDocument`/`documentToDailyLog`, `1 <= versions.size() <= 400`, `{date}_{habitId}` doc ID matching, monotonic `updatedAt`/immutable `createdAt`/`nameSnapshot` update checks, and habit/profile/dailyLog deletion denial — replacing Phase 5's temporary `dailyLogs` allow-delete test with delete denial).
- Invalid document rejection.
- Non-allowlisted UID rejection (temporary MVP owner allowlist).
- Cross-user access denial.

Do not rely only on UI hiding to prove data security.

## 5. Manual test checklist

- [ ] App loads on desktop and mobile.
- [ ] Light, dark, and system themes work.
- [ ] Habit can be created, edited, and archived.
- [ ] Habits and profile persist after reload (`createdAt` asc / `id` asc order), and failed offline saves keep typed input with a neutral error.
- [ ] Dashboard shows `"Today's progress"` (`"N of M completed so far today"` or `"No habits scheduled today"` when active habits exist with none scheduled today), today's scheduled active habits with `Completed`/`Pending` states (text + icon, read-only), and `"—"` on streak/weekly/challenge cards until Phase 7.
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
