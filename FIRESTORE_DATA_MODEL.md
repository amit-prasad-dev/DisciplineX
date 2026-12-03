# Firestore Data Model — DisciplineX

## 1. Design principles

- All personal records belong to one authenticated user.
- Keep habit definitions separate from date-specific completion records.
- Archive habits instead of deleting their history.
- Use stable document IDs and explicit schema fields.
- Store calendar dates as local date keys (`YYYY-MM-DD`) and `createdAt`/`updatedAt` audit fields as client-generated ISO 8601 strings (audit metadata only; never used in business rules).
- Add fields deliberately; avoid storing duplicate derived statistics unless performance later requires it.

## 2. Proposed structure

```text
users/{uid}
  profile/main
  habits/{habitId}
  dailyLogs/{date_habitId}
  challenges/{challengeId}
  journals/{journalId}              # future
  studySessions/{sessionId}         # future
  workoutLogs/{workoutId}           # future
```

## 3. User profile

Path: `users/{uid}/profile/main`

Created on first owner sign-in if missing via `ensureProfile`: reads `getDoc` first, and only when missing starts a Firestore `runTransaction` (re-reading inside the transaction, writing only when still missing, and retrying the transaction once on `permission-denied` or `aborted` without overwriting existing valid or invalid profiles). Theme preference stays in `localStorage` (to prevent theme flash on load), and no email address or other personal data is stored in Firestore. In Phase 5, Settings displays the stored `timeZone` read-only (`"Changing your time zone is not available yet."`), while app date keys continue using `DEFAULT_TIME_ZONE` (`Asia/Kolkata`); editing `timeZone` comes in a later phase.

Allowed fields (`firestore.rules` rejects extra keys and validates `schemaVersion == 1`):
- `schemaVersion`: number (`1`)
- `timeZone`: string (non-empty IANA time-zone identifier, `1–64` chars in `firestore.rules`; app-side `isValidIanaTimeZone` enforces capitalized segments/`UTC` and `Intl.DateTimeFormat` support, default `Asia/Kolkata`)
- `createdAt`: ISO 8601 string (`YYYY-MM-DDTHH:mm:ss.sssZ`, immutable after creation; audit only)
- `updatedAt`: ISO 8601 string (`YYYY-MM-DDTHH:mm:ss.sssZ`; audit only)

## 4. Habit document

Path: `users/{uid}/habits/{habitId}`

Habit IDs are generated client-side via Firestore `doc(collection(...)).id` (no network call) and passed into the domain `createHabit` function. The stored Firestore document does **not** contain an `id` field; the service sets `id` from `docSnap.id` on read, and `firestore.rules` allowed keys do not include `id`. Each create or edit writes the entire habit document atomically with `setDoc` (since `versions` lives inside the document). Habits are never deleted by the app (`firestore.rules` denies deletion; test cleanup during development happens via the Firebase Console).

When loaded once via `getDocs`, valid habits are sorted by `createdAt` ascending with ties broken by `id`. Malformed habit documents are not silently hidden or failed across the whole list, and the app never overwrites or auto-fixes them: valid habits still load, accompanied by a persistent neutral notice (`"1 saved habit couldn't be read and is hidden."` / `"N saved habits couldn't be read and are hidden."`) listing document IDs only. A maximum of `100` habits per user (active plus archived) is enforced in pure store logic (`createHabitInList`); because Firestore rules cannot count documents, this cap is app-side only.

Allowed fields (`firestore.rules` rejects extra keys, mirrors `HABIT_FIELD_LIMITS` bounds, and validates `schemaVersion == 1`):
- `schemaVersion`: number (`1`)
- `name`: string, required (non-empty, trimmed, `1–80` chars)
- `description`: non-empty string (`1–300` chars) or `null` (canonical stored form for none is `null`, never `""`)
- `category`: enum `'Learning' | 'Fitness' | 'Personal' | 'Health'`
- `icon`: non-empty string (`1–40` chars, icon key only) or `null` (canonical stored form for none is `null`, never `""`)
- `targetTimeLabel`: non-empty string (`1–40` chars) or `null` (canonical stored form for none is `null`, never `""`; display-only and meaningful only when latest version `targetType` is `'boolean'`)
- `startDate`: string (`YYYY-MM-DD`; editable only while in the future; moving it moves the initial version's `effectiveFrom`)
- `endDate`: string (`YYYY-MM-DD`) or `null`
- `status`: enum `'active' | 'archived'` (must be `'active'` on create)
- `archivePeriods`: array (required on every Phase 7+ habit create and update via `hasAll`, max `50` items; legacy pre-Phase-7 documents stored without `archivePeriods` are read as `[]` only in that legacy-read path and receive `archivePeriods` on their next save), each item containing:
  - `from`: string (`YYYY-MM-DD`, set to `todayKey` on archive)
  - `to`: string (`YYYY-MM-DD >= from`, set to `todayKey` on restore) or `null` while archived
- `versions`: non-empty array (`1 <= versions.size() <= 400` in rules) of effective-dated schedule/target versions ordered by `effectiveFrom` ascending, each containing:
  - `effectiveFrom`: string (`YYYY-MM-DD`; initial version matches `startDate`)
  - `frequencyType`: `daily | selected_weekdays`
  - `scheduledWeekdays`: array of `'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'` (week starts Monday; stored via one centralized ordered constant and `Date.getDay()` conversion helper; empty when `daily`)
  - `targetType`: `boolean | numeric`
  - `targetValue`: number (`> 0` and `<= 100000`; UI steps by `0.01` and rounds to `2` decimal places) or `null` (required when `targetType` is `numeric`; `null` when `boolean`)
  - `targetUnit`: non-empty string (`1–30` chars) or `null` (canonical stored form for none is `null`, never `""`; `null` when `boolean`)
- `createdAt`: ISO 8601 string (`YYYY-MM-DDTHH:mm:ss.sssZ`, immutable after creation; equal to `updatedAt` on create; audit only)
- `updatedAt`: ISO 8601 string (`YYYY-MM-DDTHH:mm:ss.sssZ`; non-decreasing on update; audit only)

Note: Firestore Security Rules mirror these bounds (`80`, `300`, `40`, `40`, `30`, `1–64` on `timeZone`, `<= 100000` on habit `targetValue` and `dailyLogs`, `1 <= versions.size() <= 400`, `archivePeriods.size() <= 50`), validate top-level habit keys (`archivePeriods` required in `hasAll` for Phase 7+ writes; omitted legacy reads handled app-side), types, enums, `YYYY-MM-DD` / ISO shapes, and validate boundary elements (`versions[0]`, `versions[versions.size() - 1]`, and first/last `archivePeriods` items). Rules cannot loop over middle elements of `versions` or `archivePeriods`, enforce 2-decimal precision, check Monday-first ordering, verify real calendar date validity (e.g. `"2026-13-45"` matches shape), check IANA time-zone membership, or count documents for the `100`-habit cap; those checks remain enforced by the app/domain layer.

Changing `name`, `description`, `category`, `icon`, or `targetTimeLabel` updates metadata in place without creating a new version. Changing schedule (`frequencyType`, `scheduledWeekdays`) or target (`targetType`, `targetValue`, `targetUnit`) uses `effectiveFrom` equal to today's local date key (`YYYY-MM-DD`; no backdating or future `effectiveFrom` in MVP); switching `targetType` from `boolean` to `numeric` clears `targetTimeLabel` to `null`. If `effectiveFrom` matches the current latest version's `effectiveFrom`, or if `startDate` is still in the future, that version is replaced in place; otherwise a new version is appended. Today's evaluation uses the new version (today is still open), while past dates evaluate against the latest version where `effectiveFrom <= date` without rewriting prior versions or recalculating historical logs.

## 5. Daily log document

ID format: `{date}_{habitId}` (for example `2026-11-29_abc123`), where `date` is a `YYYY-MM-DD` local date key and `habitId` is the habit's Firestore document ID (`^[A-Za-z0-9]{1,128}$`, containing no underscore so `{date}_{habitId}` is unambiguous).

Path: `users/{uid}/dailyLogs/{date_habitId}`

Daily logs are never deleted by the app (`firestore.rules` denies deletion); unchecking sets `completed` to `false` (numeric habits retain their partial `value`). Daily states (`Completed`, `Missed`, `Pending`, `Upcoming`, `Not scheduled`) are **derived** by one pure function and never stored. Note fields are out of scope. In Phase 7, the entire `dailyLogs` collection is loaded once per session via one `getDocs` query into one shared in-memory cache (~1,800 documents/year at 5 habits logged daily; revisit near ~5,000 logs using `{date}_{habitId}` prefix-range queries, which stay composite-index-free).

Allowed fields (`firestore.rules` rejects extra keys, enforces `logId == date + '_' + habitId`, mirrors `HABIT_FIELD_LIMITS` / `0..100000` bounds, and validates `schemaVersion == 1`):
- `schemaVersion`: number (`1`)
- `habitId`: string (`^[A-Za-z0-9]{1,128}$`; immutable after creation)
- `date`: string (`YYYY-MM-DD`, user's local date key using `DEFAULT_TIME_ZONE` `'Asia/Kolkata'` in Phase 6; immutable after creation)
- `completed`: boolean (`true` when completed for `date`; `false` otherwise; for `numeric` logs must equal `value >= targetValueSnapshot`)
- `value`: `null` when `targetTypeSnapshot` is `'boolean'`; finite number within `0..100000` (not `null`) when `targetTypeSnapshot` is `'numeric'` (the UI steps by `0.01` and rounds to `2` decimal places before saving; rules enforce `0 <= value <= 100000`; values above target are allowed, and smaller values save with `completed: false`)
- `nameSnapshot`: string (`1–80` chars; set from `habit.name` when created and immutable afterwards)
- `targetTypeSnapshot`: enum `'boolean' | 'numeric'` (refreshed on every write from the version effective on `date`)
- `targetValueSnapshot`: number (`> 0` and `<= 100000`) or `null` (`null` when `targetTypeSnapshot` is `'boolean'`; refreshed on every write from the effective version)
- `targetUnitSnapshot`: non-empty string (`1–30` chars) or `null` (`null` when `targetTypeSnapshot` is `'boolean'`; refreshed on every write from the effective version)
- `createdAt`: ISO 8601 string (`YYYY-MM-DDTHH:mm:ss.sssZ`, immutable after creation; equal to `updatedAt` on create; audit only)
- `updatedAt`: ISO 8601 string (`YYYY-MM-DDTHH:mm:ss.sssZ`, non-decreasing on update; audit only)

Snapshots preserve historical context: `nameSnapshot` records the habit's name when the log is first written, while target snapshots refresh on every write from the effective habit version on `date` to explain why `completed` has its value. When a habit switches from `numeric` to `boolean`, the next log save sets `value` to `null`; when switching from `boolean` to `numeric`, the existing log remains `Completed` until a new numeric value is saved. If a habit is edited on `todayKey` so `todayKey` becomes unscheduled after a log was already saved today, the stored log remains untouched in Firestore and is excluded from lists and counts while `Not scheduled`.

## 6. Challenge document

Path: `users/{uid}/challenges/{challengeId}` (IDs generated client-side via `doc(collection(...)).id`; `id` is set from `docSnap.id` on read and not stored inside the document; never deleted — `firestore.rules` denies deletion). Maximum `50` challenges per user (enforced app-side).

Allowed fields (`schemaVersion: 1`, `firestore.rules` rejects extra keys and requires all fields):
- `schemaVersion`: number (`1`)
- `title`: string, required (`1–80` chars, trimmed; immutable after creation)
- `description`: non-empty string (`1–300` chars) or `null` (canonical stored form for none is `null`, never `""`; immutable after creation)
- `startDate`: string (`YYYY-MM-DD`; app enforces `todayKey..todayKey+365` on create; immutable after creation)
- `durationDays`: integer (`1..365` at creation app-side, `1..730` total in rules and across extensions; stores the current total duration so `endDate = startDate + durationDays - 1` always holds app-side)
- `endDate`: string (`YYYY-MM-DD`; rules enforce `endDate >= startDate` without date arithmetic, while app enforces `endDate == startDate + durationDays - 1` and `newEndDate > previousEndDate` on extensions)
- `status`: enum `'active' | 'abandoned'` (must be `'active'` on create; once `'abandoned'`, no field on the challenge can be updated again; `upcoming`, `in progress`, `succeeded`, `not succeeded`, and `no eligible days` are derived and never stored)
- `successRule`: map, immutable after creation, either `{ type: 'allDays' }` or `{ type: 'minPercent', percent }` (`percent` integer `50..100`)
- `linkedHabitIds`: array of `1–20` habit IDs (`^[A-Za-z0-9]{1,128}$`, `active` at creation; immutable after creation)
- `extensionHistory`: array (max `50` entries, initially `[]`) of `{ previousEndDate, newEndDate, extendedAt }` (`YYYY-MM-DD`, `YYYY-MM-DD > previousEndDate`, ISO 8601 UTC string)
- `createdAt`: ISO 8601 string (`YYYY-MM-DDTHH:mm:ss.sssZ`, immutable after creation; equal to `updatedAt` on create; audit only)
- `updatedAt`: ISO 8601 string (`YYYY-MM-DDTHH:mm:ss.sssZ`, non-decreasing on update; audit only)

Update mutability: only `endDate`, `durationDays`, `status`, `extensionHistory`, and `updatedAt` may change on update; `startDate`, `title`, `description`, `successRule`, `linkedHabitIds`, and `createdAt` are immutable, and an `'abandoned'` challenge cannot change again. Do not store every derived chart value in the challenge document. Derive progress from daily records unless profiling proves otherwise.

## 7. Indexes

Create composite indexes only when Firestore reports they are required by real queries. Document each required index and its purpose in the repository.
In Phase 7, `habits`, `dailyLogs`, and `challenges` are each loaded via a single collection `getDocs` read with no `where` or `orderBy` clauses, requiring no custom composite index. In Phase 8, Analytics adds no new Firestore collections, stored aggregate documents, queries, or indexes — all charts and metrics compute purely from the existing shared `dailyLogs` session cache and `habits` state.

## 8. Schema evolution

- Store `schemaVersion: 1` on `profile/main`, `habits`, `dailyLogs`, and `challenges` documents (validated by rules), and increment if future migrations become necessary.
- Validate incoming form data before writing.
- Handle missing optional fields when reading older documents.
- Never assume all historical documents have the newest shape.
