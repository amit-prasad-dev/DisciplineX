# Business Rules — DisciplineX

This document is the source of truth for progress calculations. UI labels and charts must follow these definitions.

## 1. Date model

- A day is interpreted in the user's configured time zone (in Phase 6, `todayKey` and log `date` keys keep using `DEFAULT_TIME_ZONE` `'Asia/Kolkata'` while `profile.timeZone` stays read-only in Settings).
- A day closes at local midnight (`00:00`) in that time zone, with no grace period.
- When local midnight passes while the Daily Tracker page is open, `todayKey` updates without auto-advancing the user's selected date (`"Today"` always jumps to the current day).
- Daily keys use `YYYY-MM-DD`.
- Weekdays use text keys `'mon'`, `'tue'`, `'wed'`, `'thu'`, `'fri'`, `'sat'`, `'sun'` with the week starting on Monday, defined in one ordered constant with one centralized helper converting from JavaScript `Date.getDay()`.
- The app must not silently switch a record to the previous/next day because the browser uses UTC.
- A habit is scheduled on a date only if the date is on/after `startDate`, on/before `endDate` (if any), and matches the schedule of the latest habit version where `effectiveFrom <= date`.

## 2. Daily habit states

Daily states are **derived by one pure function** (reused across Daily Tracker, Dashboard, Calendar, streaks, challenges, and analytics) and are never stored in Firestore. State is derived from the log's stored `completed` flag; `completed` is recomputed from `value >= effectiveTargetValue` only when that log is saved again.

Daily Tracker and Dashboard (`Scheduled today`, `Today's progress`, and `Streaks`) evaluate `active` habits only (omitting habits whose `status` is `'archived'`). By contrast, **Calendar, statistics (`stats`), and challenges include archived habits for the dates they were eligible** (historical eligibility comes from `archivePeriods` plus `startDate`/`endDate`/schedule, never from current `status`, subject to the pre-Phase-7 legacy limitation in Section 6).

For a habit on a `date` relative to `todayKey`:
- **Completed:** The habit is scheduled and eligible on `date` and its log has `completed == true`.
- **Missed:** The habit is scheduled and eligible on `date`, the day has closed (`date < todayKey`), and there is no log with `completed == true`.
- **Pending:** The habit is scheduled and eligible on `date`, the day is still open (`date == todayKey`), and there is no log with `completed == true`.
- **Upcoming:** The habit is scheduled and eligible on `date` in the future (`date > todayKey`; view-only).
- **Not scheduled:** The habit is not scheduled on `date` or `date` falls inside an `archivePeriods` `[from, to)` exclusion interval.

If a log exists for a date where the habit is no longer scheduled (which can only occur for `todayKey` if today's schedule is edited after logging), the derived state is **Not scheduled**, the entry is excluded from lists and counts, and the stored log is left untouched.

A future date is never `Missed`.

## 3. Completion percentage

For a selected reporting period:

`Completion rate = completed scheduled opportunities / total scheduled opportunities × 100`

Rules:
- Exclude not-scheduled days.
- Exclude future scheduled dates.
- Decide and document whether the current in-progress day is included; recommended default is to show it separately and exclude it from the completed-period denominator until day close.
- If there are zero eligible scheduled opportunities, show `—` or an empty state, not 0%.

For a daily dashboard in Phase 6, `"Today's progress"` shows a count (`"N of M completed so far today"` for active scheduled habits, clearly labelled as today and still in progress, with no percentage; `"No habits scheduled today"` when active habits exist and none are scheduled today — never `"0 of 0"`), and Daily Tracker shows `"N of M completed"` for the selected date.
In Phase 7, pure stats helpers (`src/features/stats/`) compute per-habit `currentStreak`, `longestStreak`, and `completionRate` across scheduled and eligible days (excluding `archivePeriods` `[from, to)`):
- `completionRate` evaluates **eligible closed scheduled days** (`date < todayKey`): `completedCount / eligibleClosedCount × 100`. Excluded: not-scheduled days, `archivePeriods` intervals, future dates, and `todayKey` while still pending/in-progress. A habit with **zero eligible closed days** shows `"—"` for the rate.
- Dashboard `"Today's progress"` remains count-only (no percentage), while Dashboard shows `Streaks` (active habits only), `Weekly overview`, and `Active challenge` cards.
- In Phase 8, pure analytics functions (`src/features/stats/`) calculate across the selected reporting range (`7 days`, `30 days`, `90 days` covering `[todayKey - N, todayKey - 1]` ending yesterday, and `All time` starting at the earliest eligible closed date; every range is clamped to the earliest eligible closed date and each habit's `startDate`..`endDate`).
  - `todayKey` is always excluded from all analytics metrics (`date < todayKey`), even when completed today.
  - `hasEnoughData` requires both `closedDaysInRange >= 7` and overall `eligibleCount > 0`; it gates the overall completion rate summary and charts (`"Not enough data yet"` when false), while the per-habit completion table always renders all active habits plus archived habits with at least one eligible closed day in the range (active habits get `currentStreak`/`longestStreak` from `computeHabitStats`; archived habits show `null` / `"—"` in streak columns).
  - Overall completion trend emits Monday-first weekly buckets (`WEEK_START_KEY = 'mon'`) only for weeks with at least one closed day in the clamped range (so a Monday current week with 0 closed days is omitted), marks clamped left-edge and in-progress current weeks partial (`"so far"`), and sums numerators and denominators before rounding per Section 8.
  - Numeric value trends produce one series per `(habit, targetUnit)` across eligible closed days whose effective version is `'numeric'` and whose saved log has a non-null numeric value (missing logs omitted; partial values included), limited to at most the latest `90` closed days (`[todayKey - 90, todayKey - 1]`).

## 3b. Calendar and Weekly overview aggregate day states

The Calendar displays a Monday-first month grid (`WEEK_START_KEY = 'mon'`), and Dashboard's `Weekly overview` displays the current Monday–Sunday week. Each day summarizes all scheduled and eligible habits (including archived habits on dates they were eligible in Calendar; active habits on Dashboard) with one aggregate state shown as **text plus icon** with neutral wording and never color alone:
- **All completed:** At least one scheduled/eligible habit and all have `completed == true`.
- **Some completed:** At least one (but not all) scheduled/eligible habit has `completed == true` (a partial numeric log with `completed == false` never counts toward `Some completed`).
- **None completed:** Closed date (`date < todayKey`) with at least one scheduled/eligible habit and zero completed.
- **Pending:** Open today (`date == todayKey`) with at least one scheduled/eligible habit and zero completed.
- **Upcoming:** Future date (`date > todayKey`) with at least one scheduled/eligible habit.
- **No habits scheduled:** Zero scheduled/eligible habits on that date.

Selecting a day in Calendar displays a **view-only** list of eligible habits for that date and their derived states (marking habits whose `status == 'archived'` as `"Archived habit"`), plus an `"Open in Daily Tracker"` link (no editing in Calendar).

## 4. Current streak

A streak counts consecutive scheduled and eligible days that are completed (derived per date via `deriveHabitDailyState`, respecting effective-dated versions), not necessarily consecutive calendar dates.

- A completed scheduled day continues the streak; the **first completed scheduled day gives a streak of `1`** (`currentStreak = 1`, `longestStreak = 1`), even when that first completed day is `todayKey` before midnight close.
- A missed scheduled day breaks the streak.
- A non-scheduled day (including an ineligible date inside an `archivePeriods` `[from, to)` interval) does not break the streak.
- Future dates do not affect the current streak.
- For the current in-progress day (`todayKey`): a **still-pending `todayKey` never breaks a streak** and adds to `currentStreak` only once completed.
- A habit with zero completed eligible scheduled days (for example, zero eligible closed days and `todayKey` not completed) has `currentStreak = 0` and `longestStreak = 0`.

## 5. Longest streak

The longest streak is the highest number of consecutive completed scheduled opportunities in the habit's recorded history, using the same rules as current streak.

## 6. Habit edits and archives

- Renaming a habit must not rewrite historical name snapshots.
- Changing only `name`, `description`, `category`, `icon`, or `targetTimeLabel` updates the habit in place and does not create a new version.
- Changing schedule (`frequencyType` / `scheduledWeekdays`) or target (`targetType` / `targetValue` / `targetUnit`) uses `effectiveFrom` equal to today's local date key (`YYYY-MM-DD`; no backdating and no future `effectiveFrom` in MVP). If `effectiveFrom` equals the latest version's `effectiveFrom`, or if `startDate` is in the future, that version is replaced in place; otherwise a new effective-dated version is added while earlier versions remain intact. Today's evaluation uses the new version (today is still open).
- `startDate` is editable only while it is in the future (read-only after it has passed); editing `startDate` also moves the initial version's `effectiveFrom`.
- A new `endDate` cannot be set earlier than today (`< today`), while an untouched existing past `endDate` may remain when editing details.
- Schedule and target changes are rejected when `endDate` is set and `endDate < today`, unless `endDate` is extended (`>= today`) or cleared (`null`) in the same save.
- Switching a habit's `targetType` from `boolean` to `numeric` automatically clears `targetTimeLabel` to `null`.
- Any past date is evaluated using the latest version whose `effectiveFrom <= date`. Past history, logs, and streak inputs must never be rewritten by an edit.
- Time-based habits (for example, `"Wake up early, 5:00 AM"`) use the simple-completion (`boolean`) target type plus an optional display-only `targetTimeLabel` text field (meaningful only for `boolean`-target habits). The system does not verify completion time, and a real `time` target type is out of MVP scope.
- Archiving a habit prevents it from appearing in future active checklists.
- Archived habits cannot be edited until restored.
- Archiving must preserve all daily logs and historical analytics.
- Deleting a habit permanently should not be offered in the MVP unless a deliberate data-deletion flow is implemented.
- Daily logs may be recorded or corrected for any scheduled date from `habit.startDate` up to `todayKey` (`<= habit.endDate` when set); future dates (`> todayKey`) are view-only (`Upcoming`) and blocked from edits.
- Habits maintain `archivePeriods`, an ordered list of `{ from, to }` `YYYY-MM-DD` entries (capped at `50` entries; `to` is `null` while archived).
  - Archiving sets `from = todayKey` unconditionally (even for a habit that has not started yet) and appends `{ from: todayKey, to: null }`. When `archivePeriods` already has `50` entries, archiving is blocked with a neutral message.
  - Restoring sets `to = todayKey` on the open period, except that a **same-day archive then restore** (`from === todayKey` and `to === null`) removes the open entry rather than storing an empty `[todayKey, todayKey)` entry.
  - Any date inside `[from, to)` (`from <= date` and `to == null || date < to`) is ineligible: its derived state is `Not scheduled` and it is excluded from streaks, completion rates, Calendar, and challenges. Archiving on `todayKey` excludes `todayKey` from stats even if a completion was already logged today (known limitation). Audit timestamps (`createdAt`, `updatedAt`) are never used for archive eligibility.
  - Legacy pre-Phase-7 limitation: a habit archived before Phase 7 has no `archivePeriods` (`[]` on read). While `status == 'archived'` with no `archivePeriods`, it is excluded from statistics, Calendar, and challenges; on restore, no retroactive gap period is added, so the archived gap counts as missed.
- Habits with `status == 'archived'` never appear on the Daily Tracker or Dashboard (`Scheduled today`, `Today's progress`, `Streaks`), and their logs cannot be edited until restored (archived logs remain preserved in Firestore).
- Past dates evaluate against the effective habit version on that date (`effectiveFrom <= date`).
- Numeric `targetValue` (`> 0`) and daily log `value` (`>= 0`) are bounded to `0..100000`; UI inputs step by `0.01` and round to `2` decimal places before saving. Recording a `numeric` log sets `completed = (value >= effectiveTargetValue)` (values above target are allowed; smaller values save with `completed: false`; unchecking retains `value`), while `boolean` logs store `value: null`. Switching `numeric` to `boolean` sets `value: null` on the next save; switching `boolean` to `numeric` leaves an existing log `Completed` with an empty input until a new numeric value is saved.
- Daily logs are never deleted by the app. `nameSnapshot` is set when creating the log and never changed afterwards, while target snapshots refresh on every write from the effective version for `date`.

## 7. Challenges

- Duration at creation uses presets (`30`, `45`, `60`, `75`, `90`, `100`, `120` days) or a custom whole number `1..365` days. Start date at creation is `todayKey` or later, at most `todayKey + 365` days (app-side). Maximum `50` challenges per user (app-side).
- `durationDays` stores the **current total duration** and is updated on every extension so `endDate = startDate + durationDays - 1` always holds (total `durationDays` after extensions is at most `730` app-side).
- Linked habits (`linkedHabitIds`): `1..20` `active` habits chosen at creation (immutable afterwards). Days where a linked habit is unscheduled or inside an `archivePeriods` `[from, to)` gap are excluded; if every linked habit is later archived, the challenge stays `'active'` and evaluates eligible days as normal (and can be abandoned).
- Success rule chosen at creation (immutable): `{ type: "allDays" }` (`"every day, every linked habit completed"`) or `{ type: "minPercent", percent: <integer 50..100> }` (`"at least X% completed"`).
- Stored `status` is `'active'` or `'abandoned'` only (challenges are never deleted; abandon instead; an `'abandoned'` challenge cannot change again). Derived lifecycle states (`upcoming`, `in progress`, `succeeded`, `not succeeded`, `no eligible days`, or `abandoned`) are computed purely:
  - No early outcomes: an active started challenge remains `'in progress'` until `endDate` has closed (`todayKey > endDate`), then resolves to `'succeeded'`, `'not succeeded'`, or `'no eligible days'`.
  - Challenge days with zero eligible linked habits are excluded from both numerator and denominator; zero eligible opportunities at the end resolves to the neutral state `'no eligible days'` (never `'succeeded'`).
  - Under `allDays`: succeeds when every eligible day across `[startDate, endDate]` had all eligible linked habits completed. Under `minPercent`: rate = `completed eligible linked habit-days / all eligible linked habit-days × 100` over the closed days of the challenge (`percent` is an integer `50..100`). `"Days completed"` (both rules) counts closed challenge days on which every eligible linked habit was completed; the `minPercent` view also shows its current rate.
- `Extend` is shown on an active challenge (including an **ended, non-abandoned challenge** after `endDate` has passed) and is **not shown on an `'abandoned'` challenge**. Extensions require `newEndDate > previousEndDate` and total `durationDays <= 730` (app-side), update `endDate` and `durationDays`, append `{ previousEndDate, newEndDate, extendedAt }` to `extensionHistory` (capped at `50`), and never rewrite prior progress.

## 8. Rounding and display

- Keep full precision for calculations.
- Round displayed completion-rate percentages to **one decimal place with trailing `.0` trimmed** (for example `85.7%`, `100%`).
- Do not add rounded daily percentages to calculate a weekly percentage. Calculate the weekly numerator and denominator first, then divide.
- When there are zero eligible closed opportunities, show `—` for the completion rate (never `0%`).

## 9. Required edge-case tests

- Habit scheduled Monday/Wednesday/Friday: Tuesday does not break its streak.
- A missed scheduled day breaks the streak.
- Future scheduled dates do not count as missed.
- A habit created mid-month has no earlier scheduled opportunities.
- Archived habits retain historical results.
- A schedule change does not rewrite earlier dates.
- Dates around local midnight and UTC boundaries remain assigned to the correct local day.
- A challenge extended after partial completion retains its previous daily records.
