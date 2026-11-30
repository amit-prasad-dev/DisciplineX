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
3. On first sign-in, `users/{uid}/profile/main` is initialized if missing (`timeZone` default `Asia/Kolkata`, `schemaVersion: 1`) and shown read-only in Settings (`"Changing your time zone is not available yet."`), while app date keys continue using `DEFAULT_TIME_ZONE` (`Asia/Kolkata`). In Phase 6, Dashboard (read-only) shows `"Today's progress"` (`"N of M completed so far today"` or `"No habits scheduled today"` when active habits exist with none scheduled today, no percentage) and lists today's scheduled active habits with `Completed` / `Pending` states (text + icon); streaks, weekly overview, and active challenge cards remain `"—"` placeholders until Phase 7 (or `EmptyState` `"No habits yet"` / `"You have no active habits."` when applicable).
4. User creates their first habit.
5. User chooses its category (controlled list; MVP values: `Learning`, `Fitness`, `Personal`, `Health`; configurable categories may come later), schedule (daily or selected Monday–Sunday weekdays `mon`–`sun`), target (simple completion with optional display-only `targetTimeLabel` meaningful only for `boolean`-target habits, or numeric value + unit), and start date.
6. The habit appears on the dashboard on dates when it is scheduled.

## Flow 2: Complete a habit

1. User opens **Daily Tracker** (`/daily-tracker`; marking happens on Daily Tracker only, while Dashboard is read-only).
2. User uses previous day, next day, the `"Today"` button, or the date picker to select a date (when midnight passes while the page is open, only `todayKey` updates while the selected date stays fixed; `"Today"` jumps to the current day). Date navigation spans from the earliest `ACTIVE` habit `startDate` (or `todayKey` when none; clamped so `todayKey` is always inside the range) up to `todayKey + 30 days`. Active habits scheduled for that date appear using the effective version on that date; archived habits and `Not scheduled` habits do not appear.
3. Header shows `"N of M completed"` for the selected date; each habit row displays its name, target, derived state (`Completed`, `Missed` styled neutrally, `Pending`, or view-only `Upcoming` for future dates) with text + icon, and its input control.
4. For `startDate` through `todayKey` (`<= endDate`), the user toggles a `boolean` habit via a checkbox (`"Mark <habit name> as completed"`) or enters a `numeric` value (`0..100000`, step `0.01`, rounded to `2` decimals) and activates Save (`completed` becomes `true` when `value >= effectiveTargetValue`, or `false` when smaller); changes are announced in a live region.
5. App writes `users/{uid}/dailyLogs/{date}_{habitId}` (`nameSnapshot` fixed on creation, target snapshots updated from the effective version) without deleting log documents.
6. Daily Tracker counts/states and Dashboard (`Today's progress` + `Scheduled today`) reflect the saved log.
7. User can undo (`completed: false`, retaining any partial numeric `value`) or update the recorded value (`numeric` -> `boolean` clears `value` to `null` on the next save; `boolean` -> `numeric` starts the input empty while an existing log stays `Completed` until a value is saved).

## Flow 3: Review a past day

1. User opens Calendar.
2. User navigates to a month.
3. User selects a date.
4. App displays the habits scheduled for that date and their recorded outcomes.
5. User may correct a record if allowed by the product's editing policy.

## Flow 4: Create a challenge

1. User opens Challenges.
2. User creates a challenge title and optional description.
3. User selects start date and preset/custom duration.
4. User selects the challenge success condition and any linked habits, if applicable.
5. App calculates the end date and displays the challenge.
6. User views progress and can extend the challenge without deleting prior records.

## Flow 5: Change theme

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
