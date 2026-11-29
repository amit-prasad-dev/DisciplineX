# Changelog

Notable project changes are recorded here.

The format follows:
- Added
- Changed
- Fixed
- Removed
- Security

## Unreleased

### Added
- Initial DisciplineX project documentation.
- Product requirements, user flows, UI/UX guidelines, architecture, Firestore data model, business rules, security plan, roadmap, coding standards, testing strategy, and AI-agent instructions.
- Phase 1 project foundation:
  - Vite + React (JavaScript) scaffold (`react` `^19.3.1`, `react-dom` `^19.3.1`, `vite` `^8.4.0`, `@vitejs/plugin-react` `^6.3.0`) with `oxlint` (`^1.94.0`).
  - Tailwind CSS v4 (`tailwindcss` `^4.3.5`, `@tailwindcss/vite` `^4.3.5`) with class-based dark mode and semantic CSS color tokens in `src/index.css`.
  - Vitest (`vitest` `^5.1.2`) configured via `npm test` (`vitest run`) with sanity and theme resolution unit tests.
  - React Router Declarative Mode (`react-router` `^8.5.3`) with 7 placeholder feature routes and a catch-all Not Found route.
  - Theme context/provider (`light` / `dark` / `system`) with live OS preference tracking, `localStorage` persistence, and FOUC prevention in `index.html`.
  - Responsive `AppShell` (`lucide-react` `^1.81.0`) with desktop fixed sidebar, top utility bar, accessible mobile navigation drawer, and skip-to-content link.
- Phase 2 dashboard UI with temporary local mock data:
  - Local date formatting helper `formatLocalDate` (default `Asia/Kolkata`, `Intl.DateTimeFormat`) and `WEEK_START_DAY = 'Monday'` in `src/utils/date.js`, with midnight-boundary Vitest unit tests in `src/utils/date.test.js`.
  - Temporary Dashboard mock data in `src/features/dashboard/mockData.js` (6 sample habits, sample summary counts, Monday–Sunday sample weekly states, and an in-progress sample challenge) plus persistent `<SampleDataBanner />` (`"Sample data: not your real progress"`).
  - Dashboard cards (`TodayHeaderCard`, `TodayProgressCard`, `StreakSummaryCard`, `WeeklyOverviewCard`, `ActiveChallengeCard`, `TodayHabitsCard`) using semantic tokens and non-color-only state indicators.
  - Reusable `LoadingState`, `EmptyState` (displaying `—` instead of `0%` when no scheduled opportunities exist), and `ErrorState` components in `src/components/common/`, wired to a temporary 4-state preview control (`Sample data`, `Empty`, `Loading`, `Error`) in `DashboardPage.jsx`.
  - Note: Temporary mock data (`src/features/dashboard/mockData.js`), `<SampleDataBanner />`, and the Dashboard preview control must be removed when real data arrives in Phase 5.
- Phase 3 habit management (UI, domain logic, and temporary in-memory store):
  - Centralized weekday constants (`WEEKDAY_KEYS`, Monday-first) and calendar date-key helpers (`parseDateKey`, `weekdayFromJsDay`, `getWeekdayKeyFromDateKey`, `getLocalDateKey` via `Intl.DateTimeFormat.formatToParts`) in `src/utils/date.js` with unit tests.
  - Pure habit scheduling, validation, and immutable operations (`getEffectiveVersion`, `isHabitScheduledOn`, `validateHabitInput`, `createHabit`, `updateHabitDetails`, `updateHabitScheduleOrTarget`, `updateHabitDates`, `archiveHabit`, `restoreHabit`) supporting controlled MVP categories (`Learning`, `Fitness`, `Personal`, `Health`), display-only `targetTimeLabel` for `boolean` targets, and effective-dated `versions`.
  - Ended-habit guard in `updateHabitScheduleOrTarget` rejecting schedule/target changes when `endDate < todayKey` unless `endDate` is extended or cleared in the same save.
  - Temporary in-memory habits store (`habitStoreLogic.js` with atomic `updateHabitInList`, `HabitsContext.jsx`, `useHabits.js`, and `generateHabitId` with non-secure-context fallback) wired in `src/app/App.jsx`.
  - Habits UI: `/habits` card list (`HabitCard`) with `Active`/`Archived` switch and archive/restore actions, plus `/habits/new` (`NewHabitPage`) and `/habits/:habitId/edit` (`EditHabitPage`) sharing `HabitForm` with accessible error summaries, live effective-date preview notes, and `role="status"` announcements.
  - Phase 5 migration note: habits are stored in memory only until Phase 5 (no `localStorage`, `sessionStorage`, or IndexedDB persistence). When Firestore is added in Phase 5, the in-memory `HabitsProvider` backing will be replaced with Firestore persistence per `TECHNICAL_ARCHITECTURE.md`; how document IDs and timestamps are generated and where the data/service layer lives will be decided at the start of Phase 5.
- Phase 4 Firebase foundation and Google authentication:
  - Added Firebase Web SDK (`firebase` `^13.4.0`), validated `VITE_FIREBASE_*` and optional `VITE_OWNER_UID` config readers (`src/services/firebase/firebaseConfig.js`, `firebaseApp.js`, `ownerConfig.js`), and `.env.example` placeholders.
  - Added modular Google sign-in wrapper (`src/services/firebase/firebaseAuth.js` using `signInWithPopup`, discarding `UserCredential`) and framework-free auth controller + pure logic (`src/features/auth/authLogic.js`, `authController.js`, `authGate.js`) with Vitest unit tests.
  - Mounted `AuthProvider` (`useSyncExternalStore`) in `src/app/App.jsx` and gated all routes in `src/app/router.jsx` behind `/sign-in` (`SignInPage`), `ConfigErrorPage`, and `NoAccessPage` (with a dev-only `import.meta.env.DEV` UID helper stripped from production builds).
  - Scoped `HabitsProvider` solely inside the `ownerSignedIn` branch so signing out unmounts it and discards in-memory habits, and added display-name + `"Sign out"` controls in `TopBar` and `MobileNavDrawer`.
  - Configured Firebase CLI tooling (`firebase-tools` `^15.37.0`, `@firebase/rules-unit-testing` `^6.0.0`), `firebase.json`, `.firebaserc`, `firestore.rules` (owner UID allowlist + default deny), `npm run test:rules` emulator tests (`tests/rules/firestore.rules.test.js`), and `npm run check:rules` / `npm run deploy:rules` scripts.
  - The deploy gate (`npm run check:rules`) no longer depends on a unit test reading the live `firestore.rules` file (`npm test` tests `rulesConfig.js` against pure fixtures only).
  - Phase 5 migration notes: habits stay memory-only and the app performs zero Firestore reads or writes yet; Dashboard sample data (`src/features/dashboard/mockData.js`), `<SampleDataBanner />`, and the preview control remain temporary; `firestore.rules` enforces ownership/allowlist only and has no schema or data-validation rules yet.
- Phase 5 Firestore integration, async habits & profile persistence, real Dashboard, and read-only Settings:
  - Package versions (`package.json`): `firebase` (`^13.4.0`), `react` / `react-dom` (`^19.3.1`), `react-router` (`^8.5.3`), `lucide-react` (`^1.81.0`), `tailwindcss` / `@tailwindcss/vite` (`^4.3.5`), `vite` (`^8.4.0`), `vitest` (`^5.1.2`), `oxlint` (`^1.94.0`), `@firebase/rules-unit-testing` (`^6.0.0`), and `firebase-tools` (`^15.37.0`).
  - Bundle and gRPC audit: `@grpc/grpc-js` is present in `node_modules` as a transitive dependency (flagged by `npm audit --omit=dev`) and is absent from the production bundle (no match for `grpc-js|@grpc|http2` in `dist/assets/*.js`; the word `"grpc"` alone matches Firestore's own browser code and is a known false positive; re-run this check at every release and whenever `firebase` is updated). Production JS bundle size: `941.44 kB` (`gzip: 280.68 kB`, up from `458.19 kB` before Firestore).
  - Firestore services & error handling: added shared memory-cache Firestore accessor (`src/services/firebase/firestoreDb.js`), error classifier (`src/services/firebase/firestoreErrors.js`), pure habit document mapping (`src/services/habits/habitDocument.js`, `schemaVersion: 1`, no stored `id` field), and injected habits service (`src/services/habits/habitsService.js`, `habitsServiceInstance.js` using `doc(collection(...)).id`, `getDocs` sorted by `createdAt` ascending then `id`, atomic full-doc `setDoc` without merge, and malformed-document isolation).
  - Security Rules & emulator tests: updated `firestore.rules` with `profile/main` and `habits` validation (`schemaVersion == 1`, exact keys with no stored `id`, `HABIT_FIELD_LIMITS` bounds, enum/date/ISO checks, `1 <= versions.size() <= 400`, immutable `createdAt`, monotonic `updatedAt`, version history guards, and delete denial by omitting `allow delete`), plus expanded `tests/rules/firestore.rules.test.js` (`npm run test:rules`) alongside `npm run check:rules`.
  - Async habits controller & UI: added framework-free `src/features/habits/habitsController.js`, `habitsViewState.js`, and `components/HabitsStatusBlocks.jsx`; wired `HabitsContext.jsx` in `ownerSignedIn`; enforced the `100`-habit limit in `habitStoreLogic.js`, 10s slow-load note (`"Still loading… check your connection."`), 15s save timeout -> `unconfirmed` state (`"Couldn't confirm the last save. Reload the page to see what was saved."`), form input preservation on errors, malformed-habit ID notices, and cancellation of late post-sign-out/unmount responses.
  - Real Dashboard: removed `src/features/dashboard/mockData.js`, `<SampleDataBanner />`, and the preview switcher; wired `DashboardPage.jsx`, `ScheduledTodayCard.jsx`, `DashboardPlaceholderCard.jsx`, `scheduledHabits.js`, and `useTodayKey.js` (`DEFAULT_TIME_ZONE` `'Asia/Kolkata'`) to live habits with `"—"` placeholder cards and real loading/error/`noHabits`/`noActiveHabits` states.
  - User profile & read-only Settings: added `src/services/profile/` (`profileDocument.js`, `profileService.js`, `profileServiceInstance.js`), `src/features/profile/profileController.js`, `src/context/ProfileContext.jsx`, `src/hooks/useProfile.js`, and read-only time-zone display on `SettingsPage.jsx` (`users/{uid}/profile/main` initialized on first owner sign-in via `getDoc` + `runTransaction` when missing).
  - Known leftovers (not removed in Phase 5): `generateHabitId` in `src/features/habits/habitStoreLogic.js`, `getProfile` in `src/services/profile/profileService.js`, unused `metricLabel`/`metricValue`/`metricHint` props of `src/components/common/EmptyState.jsx`, unused store actions `updateHabitDetails` / `updateHabitScheduleOrTarget` / `updateHabitDates` on `habitsController` / `HabitsContext`, and `WEEK_START_DAY` / `WEEK_START_KEY` in `src/utils/date.js` (reserved for Phase 6).
  - Phase 6 notes: `dailyLogs` and `challenges` rules in `firestore.rules` remain owner-only without schema validation until Phases 6–7; Dashboard progress/streak/weekly/challenge cards intentionally show `"—"` until Phases 6–7; `todayKey` still uses `DEFAULT_TIME_ZONE` (`Asia/Kolkata`); align the ambiguous-save message in `firestoreErrors.js` with the controller's unconfirmed message (check whether it is reachable); live `npm run deploy:rules` and browser verification remain manual gates.
  - Phase 6/7 notes: calendar, streaks, and analytics need an archive date (for example `archivedOn`) so history stays accurate; this is a Phase 7 decision.
