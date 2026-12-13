# User Flows — DisciplineX

## Primary navigation

- Dashboard
- Habits
- Daily Tracker
- Calendar
- Challenges
- Analytics
- Settings

Future navigation items (Study, Fitness, Journal) should be added only when those modules are scheduled for implementation.

## Flow 1: First-time setup

1. User opens DisciplineX.
2. All routes are gated behind `/sign-in`: user signs in with Google (`signInWithPopup`); non-allowlisted accounts see `"This account doesn't have access yet"` with Sign out; signing out unmounts in-memory habit state (Firestore uses default memory cache with no disk persistence; SDK in-memory cache lives for the page session).
3. On first sign-in, `users/{uid}/profile/main` is initialized if missing (`timeZone` default `Asia/Kolkata`, `schemaVersion: 1`) and shown read-only in Settings (`"Changing your time zone is not available yet."`), while app date keys continue using `DEFAULT_TIME_ZONE` (`Asia/Kolkata`). In Phase 7, Dashboard (read-only) shows `"Today's progress"` (`"N of M completed so far today"` or `"No habits scheduled today"`, no percentage), `"Scheduled today"` (`Completed`/`Pending` states with text + icon when history is ready, or habit names without state badges while history is `loading` or `loadError`), `"Streaks"` (current/longest per active habit), `"Weekly overview"` (Monday–Sunday aggregate day states), and `"Active challenge"` (in-progress earliest `endDate`, else upcoming earliest `startDate`, or neutral `"—"` + `"Create a challenge"`), reading from the shared single-load `dailyLogs` session cache (with one shared Dashboard Retry banner if history fails to load).
4. User creates their first habit.
5. User chooses its category (controlled list; MVP values: `Learning`, `Fitness`, `Personal`, `Health`; configurable categories may come later), schedule (daily or selected Monday–Sunday weekdays `mon`–`sun`), target (simple completion with optional display-only `targetTimeLabel` meaningful only for `boolean`-target habits, or numeric value + unit), and start date.
6. The habit appears on the dashboard on dates when it is scheduled.

## Flow 2: Complete a habit

1. User opens **Daily Tracker** (`/daily-tracker`; marking happens on Daily Tracker only, while Dashboard is read-only).
2. User uses previous day, next day, the `"Today"` button, or the date picker to select a date (when midnight passes while the page is open, only `todayKey` updates while the selected date stays fixed; `"Today"` jumps to the current day). Date navigation spans from the earliest `ACTIVE` habit `startDate` (or `todayKey` when none; clamped so `todayKey` is always inside the range) up to `todayKey + 30 days`. Active habits scheduled for that date appear using the effective version on that date; archived habits and `Not scheduled` habits do not appear.
3. Header shows `"N of M completed"` for the selected date; each habit row displays its name, target, derived state (`Completed`, `Missed` styled neutrally, `Pending`, or view-only `Upcoming` for future dates) with text + icon, and its input control.
4. For `startDate` through `todayKey` (`<= endDate`), the user toggles a `boolean` habit via a checkbox (`"Mark <habit name> as completed"`) or enters a `numeric` value (`0..100000`, step `0.01`, rounded to `2` decimals) and activates Save (`completed` becomes `true` when `value >= effectiveTargetValue`, or `false` when smaller); changes are announced in a live region.
5. App writes `users/{uid}/dailyLogs/{date}_{habitId}` (`nameSnapshot` fixed on creation, target snapshots updated from the effective version) without deleting log documents.
6. Daily Tracker counts/states, Dashboard cards, Calendar, stats, and challenges read from the updated shared `dailyLogs` cache without extra Firestore reads.
7. User can undo (`completed: false`, retaining any partial numeric `value`) or update the recorded value (`numeric` -> `boolean` clears `value` to `null` on the next save; `boolean` -> `numeric` starts the input empty while an existing log stays `Completed` until a value is saved).

## Flow 3: Review a past day

1. User opens Calendar.
2. User navigates across months on the Monday-first grid (reading from the shared `dailyLogs` cache with aggregate day states shown as text + icon).
3. User selects a date.
4. App displays a view-only list of habits eligible on that date (including archived habits on dates they were eligible per `archivePeriods`, labeled `"Archived habit"`) and their derived outcomes, plus an `"Open in Daily Tracker"` link (`/daily-tracker?date=YYYY-MM-DD`, read once on initial tracker load when habits become ready; no editing in Calendar).

## Flow 4: Create a challenge

1. User opens Challenges.
2. User creates a challenge title (`1–80` trimmed) and optional description (`1–300`).
3. User selects start date (`todayKey` to `todayKey + 365`) and duration (`30`, `45`, `60`, `75`, `90`, `100`, `120` days or custom `1`–`365`).
4. User chooses `"every day, every linked habit completed"` (`{ type: 'allDays' }`) or `"at least X% completed"` (`{ type: 'minPercent', percent: 50..100 }`) and selects `1`–`20` `active` linked habits.
5. App calculates `endDate = startDate + durationDays - 1`, stores `status: 'active'`, and displays derived lifecycle state (`upcoming`, `in progress`, `succeeded`, `not succeeded`, `no eligible days`), `"Day X of N"`, and `"Days completed"` (plus rate for percentage challenges).
6. User sees the `Extend` control on any un-abandoned challenge (including an ended, non-abandoned challenge after `endDate` has passed) and can extend it (`newEndDate > previousEndDate`, total `durationDays <= 730`, up to `50` extensions recorded in `extensionHistory` without erasing progress) or abandon it (never deleted; an abandoned challenge does not show `Extend`).

## Flow 5: View analytics

1. User opens **Analytics** (`/analytics`, lazy-loaded with an error boundary for a failed chunk load; bundle size measured before and after adding the chart library).
2. Analytics reuses the single-load `dailyLogs` session cache and loaded `habits` with no extra Firestore reads.
3. User chooses a reporting range (`7 days`, `30 days`, `90 days` ending yesterday, or `All time`; each habit starts no earlier than its own `startDate`, and `todayKey` is excluded until it closes).
4. When fewer than 7 closed days (or zero eligible opportunities) exist in the clamped range, Analytics displays a neutral `"Not enough data yet"` message for the overall rate, weekly trend, and charts while still showing the Per-habit completion table (with archived habits' streaks shown as `"—"`). Otherwise it renders the four MVP charts (overall Monday-first weekly completion trend omitting open weeks with zero closed days and labeling partial current weeks `(so far)`, per-habit completion rate over scheduled eligible closed days excluding archived periods, weekday pattern, and collapsible `<details>` numeric value trends per habit and unit limited to the last `90` closed days), each paired with a `"Jump to the data table"` link and data table using theme-aware colors where meaning never depends on color alone.

## Flow 6: Change theme

1. User opens Settings or uses the theme control.
2. User chooses Light, Dark, or System.
3. App applies the theme immediately.
4. Preference is persisted for the next visit.

## Empty and error states

Every major page must handle:
- No data yet.
- Loading data.
- Network unavailable.
- Permission denied.
- Invalid form input.
- Save failure with a retry path.

Do not show fabricated sample statistics as if they were real user data. If demo data is used during UI development, label it clearly and remove it from production behavior.
