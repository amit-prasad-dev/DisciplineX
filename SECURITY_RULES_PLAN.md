# Security Rules Plan — DisciplineX

## 1. Security baseline

Firebase client configuration is not a security boundary. Firestore Security Rules must enforce ownership.

Before any private user data is stored in Firestore:
- Enable Firebase Authentication.
- Require a signed-in user for all private reads and writes.
- Scope every record beneath `users/{uid}`.
- Verify `request.auth.uid == uid` in rules.
- For the temporary personal-use MVP, also restrict access in `firestore.rules` to the allowlisted owner Firebase UID (obtained from the Firebase Console after the first Google sign-in; updated if the owner account is ever deleted and re-created). Remove or replace this temporary allowlist before any public multi-user release.
- Deny access by default.

## 2. Ownership model

A signed-in user may access only:
`users/{their-auth-uid}/...`

A user must never be able to supply another UID and read or modify that user's data.

## 3. Validation

Rules enforce for `users/{uid}/profile/main` (other `profile` doc IDs denied) and `users/{uid}/habits/{habitId}`:
- Exact allowed keys (`hasOnly` and `hasAll`): `schemaVersion == 1`; habit documents include required `archivePeriods` on Phase 7+ writes and do not include an `id` field.
- Allowed enum values (`category`: `'Learning' | 'Fitness' | 'Personal' | 'Health'`; `status`: `'active' | 'archived'`, with `'active'` required on habit create).
- Field types and regex shapes (`YYYY-MM-DD` shape for `startDate`/`endDate`/`effectiveFrom`, and `YYYY-MM-DDTHH:mm:ss.sssZ` shape for `createdAt`/`updatedAt`).
- String and list bounds mirroring `HABIT_FIELD_LIMITS`: `name` (`1–80`), `description` (`null` or `1–300`), `icon` (`null` or `1–40`), `targetTimeLabel` (`null` or `1–40`), `targetUnit` (`null` or `1–30`), profile `timeZone` (`1–64`), `1 <= versions.size() <= 400`, and `archivePeriods.size() <= 50`.
- First and last `versions` items validated via `validVersion`: exact keys, `frequencyType`/`targetType` enums, `scheduledWeekdays` (`<= 7`, unique via `toSet().size()`, allowed `'mon'..'sun'` keys, empty when `daily`, non-empty when `selected_weekdays`), `targetValue` (`null` for `boolean`, `> 0` and `<= 100000` for `numeric`), and `versions[0].effectiveFrom == startDate`. In Phase 7, `archivePeriods` (`is list`, `size() <= 50`) validates first and last items (`{ from, to }` exact keys, `isDateKey(from)`, and `to == null || (isDateKey(to) && to >= from)`).
- Immutable/monotonic audit & version checks: `createdAt == updatedAt` on habit create; `createdAt` unchanged and `updatedAt` non-decreasing on habit and profile updates; `versions.size()` non-shrinking and `versions[0]` unchanged once `resource.data.versions.size() >= 2`.
- In Phase 6, rules also validate `users/{uid}/dailyLogs/{logId}`:
  - Exact allowed keys (`hasOnly` and `hasAll`): `schemaVersion == 1`, `habitId`, `date`, `completed`, `value`, `nameSnapshot`, `targetTypeSnapshot`, `targetValueSnapshot`, `targetUnitSnapshot`, `createdAt`, `updatedAt`.
  - Document ID matches `logId == data.date + '_' + data.habitId`; `data.habitId is string && data.habitId.matches('^[A-Za-z0-9]{1,128}$')` (no underscores); `isDateKey(data.date)` and `isIsoUtcTimestamp(data.createdAt / data.updatedAt)`.
  - Types & bounds: `data.completed is bool`; `nameSnapshot` (`1–80` chars); `targetTypeSnapshot in ['boolean', 'numeric']`; when `targetTypeSnapshot == 'boolean'`, `value == null`, `targetValueSnapshot == null`, and `targetUnitSnapshot == null`; when `targetTypeSnapshot == 'numeric'`, `value is number && value >= 0 && value <= 100000`, `targetValueSnapshot is number && targetValueSnapshot > 0 && targetValueSnapshot <= 100000`, `targetUnitSnapshot` is `null` or `1–30` chars, and `completed == (value >= targetValueSnapshot)`.
  - Create, update, and delete guards: `createdAt == updatedAt` on create; `createdAt`, `date`, `habitId`, and `nameSnapshot` immutable on update (`date` and `habitId` are also structurally bound by `logId`); `updatedAt` non-decreasing on update; deletion denied (no `allow delete` rule).
- In Phase 7, rules replace the owner-only `challenges` placeholder with full validation for `users/{uid}/challenges/{challengeId}`:
  - Exact allowed keys (`hasOnly` and `hasAll`, no stored `id`): `schemaVersion == 1`, `title`, `description`, `startDate`, `endDate`, `durationDays`, `status`, `successRule`, `linkedHabitIds`, `extensionHistory`, `createdAt`, `updatedAt`.
  - Types & bounds: `title` (`1–80`), `description` (`null` or `1–300`), `isDateKey(startDate)`, `isDateKey(endDate)` and `endDate >= startDate` (no date arithmetic in rules — `endDate == startDate + durationDays - 1` stays app-side), `durationDays` int `1..730` (`1..365` on create stays app-side), `status in ['active', 'abandoned']` (`'active'` on create), `successRule` is a map with either exact key `type == 'allDays'` (`keys().size() == 1`) or exact keys `{ type: 'minPercent', percent }` (`keys().size() == 2` with int `50 <= percent <= 100`), `linkedHabitIds` list (`1 <= size() <= 20`, first & last items match `^[A-Za-z0-9]{1,128}$`), `extensionHistory` list (`size() <= 50`, first & last items validated for exact keys `{ previousEndDate, newEndDate, extendedAt }` with `isDateKey(previousEndDate)`, `isDateKey(newEndDate)`, `newEndDate > previousEndDate`, and `isIsoUtcTimestamp(extendedAt)`), and ISO UTC `createdAt`/`updatedAt`.
  - Create, update, and delete guards: `createdAt == updatedAt` and `extensionHistory.size() == 0` on create; on update, `resource.data.status == 'active'` (an `'abandoned'` challenge cannot change again), only `endDate`, `durationDays`, `status`, `extensionHistory`, and `updatedAt` may change (`startDate`, `title`, `description`, `successRule`, `linkedHabitIds`, and `createdAt` are immutable), `updatedAt >= resource.data.updatedAt`, `durationDays >= resource.data.durationDays`, and `extensionHistory.size() >= resource.data.extensionHistory.size()`; deletion denied (no `allow delete` rule; users abandon instead). No composite index is needed.
- Known rules limits (enforced in app/domain layer instead): `isDateKey` checks shape only (`"2026-13-45"` passes shape checks, while the app checks real calendar validity), rules cannot do date arithmetic (`endDate == startDate + durationDays - 1` and `todayKey..todayKey+365` stay app-side), middle elements of `versions`, `archivePeriods`, `linkedHabitIds`, and `extensionHistory` cannot be iterated in rules, Monday-first `scheduledWeekdays` ordering stays app-side, numeric `2`-decimal rounding stays app-side, IANA `timeZone` validity is checked by the app, collection counts (`100`-habit cap, `50`-challenge cap) are app-side only, and cross-document checks (`dailyLogs.habitId` or `challenges.linkedHabitIds` referencing existing active/eligible habits, `date <= todayKey`) stay in the app/domain layer.

Habit, profile, daily log, and (Phase 7) challenge deletion is denied in `firestore.rules` (no `allow delete` rule — habits are archived, daily logs store `completed: false`, challenges are abandoned, and test documents created during development can only be deleted in the Firebase Console). Phase 5/6/7 rules validation and emulator tests must be updated and deployed before the app writes the validated fields or collections.

Client-side validation improves usability but does not replace server-enforced rules.

## 4. Authentication

Initial private release:
- Use Firebase Authentication with **Google sign-in only** (`signInWithPopup`; no email/password, password reset, or email-verification screens in MVP).
- Enforce personal-use access in `firestore.rules` via the allowlisted owner Firebase UID (no Cloud Functions and no Identity Platform blocking functions).
- Compare `user.uid` against `VITE_OWNER_UID` (`.env.local`) for client-side UX only (`firestore.rules` remains the real security boundary), showing a neutral `"This account doesn't have access yet"` page with a `"Sign out"` button and loading no data when non-allowlisted.
- Do not hard-code credentials.
- Provide sign-out (`AuthProvider` / `HabitsProvider` unmount clears app state; Firestore uses its default memory cache with no persistent disk cache so nothing remains on disk, while the SDK's in-memory cache lives only for the page session — acceptable for the owner-only MVP).
- Handle expired sessions and authentication errors.

Future public release:
- Remove or replace the temporary owner UID allowlist in Security Rules.
- Terminate the Firestore instance or reload the page on sign-out so the SDK's in-memory cache cannot carry across users.
- Add a tested registration and account recovery flow.
- Consider email verification and abuse protections.
- Add account deletion and data export processes.

## 5. Secrets and configuration

- This repository is public: never commit `.env` or `.env.local` files, personal email addresses, service-account keys, or any private keys.
- Add `.firebase/` to `.gitignore` when Firebase CLI files appear. `firebase.json` and `.firebaserc` may be committed (the project ID is not a secret).
- Firebase web config (`VITE_FIREBASE_*`) is public by design and is not a secret; security is enforced by Authentication and Firestore Security Rules.
- Commit only `.env.example` placeholders.
- Never put Firebase Admin SDK service-account keys in the browser.
- Never expose privileged server credentials in `VITE_*` variables.

## 6. Testing

Run automated rules tests against the local Firestore emulator using `@firebase/rules-unit-testing` via a separate script (`npm run test:rules`) so plain `npm test` never requires Java or the emulator (requires Java JDK 11+ baseline, or Java 21+ for current Cloud Firestore emulator releases — re-check the current Firebase docs when installing). Validate `firestore.rules` before deploying with `npm run check:rules` (and deploy via `npm run deploy:rules`).

Before deployment, test:
- Unauthenticated read is denied.
- Unauthenticated write is denied.
- Signed-in user whose UID is not the allowlisted owner UID is denied.
- User A cannot read User B's data.
- User A cannot create data under User B's path.
- Invalid document shapes are rejected and `deleteDoc` deletion is denied on `habits`, `profile/main`, `dailyLogs`, and (Phase 7) `challenges` (plus `archivePeriods` validation on `habits`, immutable challenge fields, and frozen abandoned challenges).
- Valid owner operations succeed.

## 7. Deployment gate

Do not deploy a Firestore-backed application with open rules such as `allow read, write: if true`. Do not use temporary test-mode rules in production.

Before public deployment (Phase 10):
- Add the deployed domain(s) to Firebase Authentication Authorized Domains (`localhost` is allowed by default).
- Restrict the Firebase web API key to the app's domains in Google Cloud Console.
