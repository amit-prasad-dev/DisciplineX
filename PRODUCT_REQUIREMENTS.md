# Product Requirements — DisciplineX

## 1. Product summary

DisciplineX is a personal discipline and productivity tracker. It helps the user define habits, record daily completion, follow challenges, and understand consistency over time.

The first release is personal-use only. The data model and security model should be suitable for future multi-user support without requiring a complete rewrite.

## 2. Goals

- Record habits and daily outcomes.
- Make today's priorities visible at a glance.
- Calculate streaks and completion rates consistently.
- Show historical activity in a calendar.
- Support challenges with configurable durations.
- Provide light and dark themes.
- Work on desktop and mobile screens.

## 3. Non-goals for the initial release

- Social feeds, friends, leaderboards, or public profiles.
- AI coaching or automatic habit recommendations.
- Payments, subscriptions, or advertising.
- Wearable/device integrations.
- Push notifications and email reminders.
- Complex team or organization management.
- Email/password sign-in, password reset, and email-verification screens (MVP uses Google sign-in only).
- Cloud Functions and Identity Platform upgrades (blocking functions); MVP stays on the free Spark plan.
- Analytics heatmap (Calendar already covers historical day grid views), data export, and sharing (out of scope for MVP Analytics).

## 4. Target user

Initially, one individual uses the application to track personal routines, learning, fitness, and self-reflection. Later, multiple independent users may register and maintain private data.

## 5. Functional requirements

### 5.1 Dashboard
- Show the current local date.
- Show `"Today's progress"` as a count (`"N of M completed so far today"`, or `"No habits scheduled today"` when active habits exist with none scheduled today, without percentages; charts and weekly/monthly trends stay in Phase 8).
- Show `"Streaks"` (`current` and `longest` streak in scheduled days for each active habit in Phase 7).
- Show today's scheduled active habits (`Completed` or `Pending` state with text + icon, read-only; marking happens on Daily Tracker).
- Show `"Weekly overview"` (current Monday-to-Sunday week with one aggregate state per day using text + icon in Phase 7).
- Show `"Active challenge"` (the `in progress` challenge with the earliest `endDate`, else the `upcoming` one with the earliest `startDate`, displaying title, `"Day X of N"`, days completed, and the rule, or neutral `"—"` with a `"Create a challenge"` link).
- Provide clear empty states when there are no habits or logs, and show `"Loading…"` or `"—"` in the four log-dependent cards with one shared Dashboard `Retry` banner when history fails to load (`Scheduled today` lists habit names without state badges).

### 5.2 Habit management
A user can:
- Create, view, edit, archive, and restore a habit.
- Set a name, optional description, category (controlled list; MVP values `Learning`, `Fitness`, `Personal`, `Health`; configurable categories may come later), icon, frequency, target, unit, optional display-only `targetTimeLabel` (meaningful only for simple-completion `boolean` habits; time verification is out of MVP scope), and start date (`startDate` is editable only while in the future).
- Choose a daily schedule or selected weekdays (`mon`, `tue`, `wed`, `thu`, `fri`, `sat`, `sun`, week starting Monday).
- Set a measurable numeric target (`> 0` and `<= 100000`, `2`-decimal UI rounding), such as 60 minutes or 2 problems, or use a simple-completion (`boolean`) target (optionally with display-only `targetTimeLabel`).
- Edit metadata (`name`, `description`, `category`, `icon`, `targetTimeLabel`) without versioning, or update schedule/target as an effective-dated version (`effectiveFrom` = today's local date key, replacing in place on same-day or future-`startDate` edits) without altering past history or logs.
- Archived habits cannot be edited until restored.
- Mark a scheduled active habit as completed or incomplete (`completed: false`, retaining numeric partial values without deleting logs) for a permitted date (`startDate` through `todayKey`, `<= endDate`).
- Correct a completion record when an honest mistake was made.

Habit deletion should not erase historical logs. Prefer archive/soft-delete behavior.

### 5.3 Daily tracking
- Display active habits scheduled for the selected date (using the effective version on that date; archived habits do not appear on Daily Tracker or Dashboard for past, present, or future dates).
- Allow completion and uncompletion via a boolean checkbox or a numeric input (`0..100000`, step `0.01`, rounded to `2` decimals) + Save action, storing `completed: false` without deleting logs when unchecked (numeric logs retain their partial value).
- Permit edits from `startDate` to `todayKey` (`<= endDate`); future dates are view-only (`Upcoming`), and days close at local midnight with no grace period.
- Store the date of the record as a `YYYY-MM-DD` date key in `DEFAULT_TIME_ZONE` (`Asia/Kolkata`) in Phase 6 (while `profile.timeZone` remains read-only in Settings).
- Derive and display `Completed`, `Missed` (styled neutrally), `Pending`, `Upcoming`, and `Not scheduled` states with text + icon (never color alone).
- Do not create a completion record merely because a habit appears on screen.

### 5.4 Streaks and completion
- Calculate current and longest streaks using the rules in `BUSINESS_RULES.md`.
- Calculate completion rate using scheduled opportunities, not calendar days on which the habit was inactive.
- Allow the user to inspect the records behind a statistic.

### 5.5 Calendar
- Show a Monday-first month grid with one aggregate completion state per day (`All completed`, `Some completed`, `None completed` for a closed day, `Pending` for today, `Upcoming`, `No habits scheduled`) using neutral text + icon (never color alone).
- Allow navigation between months.
- Selecting a date displays a view-only list of that day's eligible habits (including archived habits on dates they were eligible per `archivePeriods`, labeled `"Archived habit"`) and their derived states, plus an `"Open in Daily Tracker"` link (no editing in Calendar).
- Use accessible labels; do not rely on color alone.

### 5.6 Challenges
- Create a challenge with title (`1–80` trimmed), optional description (`1–300` or `null`), start date (`todayKey` to `todayKey + 365`), duration (presets `30`, `45`, `60`, `75`, `90`, `100`, `120` days or custom `1` to `365` whole days; `endDate = startDate + durationDays - 1`), and `1` to `20` `active` linked habits (max `50` challenges per user).
- Choose the success rule at creation: either `"every day, every linked habit completed"` (`{ type: "allDays" }`) or `"at least X% completed"` (`{ type: "minPercent", percent: <integer 50..100> }`).
- Store status as `'active'` or `'abandoned'` only (abandon instead of deleting; immutable once abandoned) and derive lifecycle states (`upcoming`, `in progress`, `succeeded`, `not succeeded`, `no eligible days`), `"Day X of N"`, `"Days completed"` (closed days with all eligible linked habits completed, plus current rate for `minPercent`), without resolving an outcome early before `endDate` closes or claiming success merely because `endDate` passed.
- Show `Extend` on un-abandoned challenges anytime (including ended, non-abandoned challenges after `endDate` passes; an `abandoned` challenge does not get `Extend`), requiring `newEndDate > previousEndDate` and total `durationDays <= 730`, updating `durationDays` and `endDate`, recording `{ previousEndDate, newEndDate, extendedAt }` in `extensionHistory` (max `50`), and preserving all prior progress.

### 5.7 Analytics
- Calculate all analytics purely from the shared single-load `dailyLogs` session cache and loaded `habits` in `src/features/stats` (no extra Firestore reads and no stored aggregates); chart components only render pure outputs.
- Support reporting ranges of `7 days`, `30 days`, `90 days` (`N` closed days `[todayKey - N, todayKey - 1]` ending yesterday, clamped to the earliest eligible closed date), and `All time` (starting at the earliest eligible closed date, with each habit's window starting no earlier than its own `startDate`).
- Count scheduled eligible closed days only (`date < todayKey`; `todayKey` is always excluded from all analytics metrics even when completed today, alongside not-scheduled days, `archivePeriods`, and future dates).
- Include every active habit in the per-habit completion table (with archived habits included when they have at least one eligible closed day in the range, and archived-habit streak columns shown as `"—"`), ungated by the 7-day overall threshold.
- Gate the overall completion rate summary and charts with `hasEnoughData` (requiring at least `7` closed calendar days in the clamped range AND `eligibleCount > 0`), showing `"Not enough data yet"` instead of a chart when unmet.
- Render four MVP charts using Recharts on the lazy-loaded `/analytics` route with an error boundary for a failed chunk load (bundle size measured before and after adding the chart library):
  - Overall completion trend (Monday-first weekly buckets; emitting only weeks containing at least one closed day in the range, labeling partial clamped/current weeks).
  - Per-habit completion rate.
  - Weekday pattern.
  - Numeric value trend per `(habit, targetUnit)` for days whose effective version has `targetType === 'numeric'` and a saved non-null numeric log (missing logs omitted, partial logs included), limited to at most the last `90` closed days.
- Pair each chart with a data table, use theme-aware colors, and never let meaning depend on color alone.
- Keep heatmap, export, and sharing out of MVP scope (Calendar covers the day-grid history).

### 5.8 Theme and settings
- Support light, dark, and system theme preference.
- Persist the selected preference.
- Display the stored profile time zone read-only (`DEFAULT_TIME_ZONE` `'Asia/Kolkata'` continues to govern `todayKey` in Phase 7; time-zone editing remains deferred).
- Provide a way to review account/data settings when authentication is introduced.

### 5.9 Future modules (not part of the first MVP)
- Study sessions and topic tracking.
- Fitness/workout logs.
- Daily journal.
- Advanced analytics and reports.
- Reminders and notifications.

## 6. Quality requirements

- Responsive at mobile, tablet, and desktop widths.
- Keyboard-accessible interactive controls.
- Loading, empty, success, and error states.
- Form validation with useful messages.
- No secrets in source control.
- Firestore access restricted by authenticated user ownership plus a temporary owner Firebase UID allowlist for personal use (default deny everywhere else).
- Avoid unnecessary reads and writes; use appropriate Firestore queries and indexes.
- Keep business calculations testable independently of React components.

## 7. MVP acceptance criteria

The MVP is acceptable when:
1. The user can create, edit, archive, and list habits.
2. The user can mark a scheduled habit complete or incomplete for a date.
3. Reloading the app preserves the data.
4. Historical daily records remain available after a habit is edited or archived.
5. Current streak, longest streak, and completion rate follow `BUSINESS_RULES.md`.
6. Calendar navigation shows accurate historical status.
7. Light and dark themes both work.
8. Firestore rules prevent one user from reading or changing another user's records.
9. The production build completes without errors.
10. Core calculations and data operations have tests.
