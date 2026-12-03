# DisciplineX

**Tagline:** Build Discipline. Master Consistency.

DisciplineX is a personal productivity and habit-tracking web application. The first release is intended for one person's use, with an architecture that can later support multiple users.

## Product goals

- Make daily habits easy to define and track.
- Show progress honestly through completion rates, streaks, and history.
- Support time-bound discipline challenges.
- Keep historical records when a habit is edited, archived, or discontinued.
- Provide a clear, responsive dashboard with light and dark themes.
- Keep the first release focused; add study, fitness, journaling, and advanced analytics incrementally.

## Technology

- React + Vite + JavaScript
- Tailwind CSS (v4 via `@tailwindcss/vite`)
- React Router
- Lucide React
- Vitest (unit testing)
- oxlint (linting)
- Recharts (when analytics are implemented)
- Firebase Authentication (Google sign-in)
- Cloud Firestore
- Firebase Hosting (deployment stage)
- Free Firebase Spark plan (MVP)
- Git and GitHub

## Documentation

| File | Purpose |
|---|---|
| `PRODUCT_REQUIREMENTS.md` | Product scope, users, features, and acceptance criteria |
| `USER_FLOWS.md` | Main user journeys and navigation |
| `UI_UX_GUIDELINES.md` | Visual system, layout, responsive and accessibility guidance |
| `TECHNICAL_ARCHITECTURE.md` | Frontend and Firebase architecture |
| `FIRESTORE_DATA_MODEL.md` | Collections, document fields, and data relationships |
| `SECURITY_RULES_PLAN.md` | Authentication and Firestore security requirements |
| `BUSINESS_RULES.md` | Streak, completion, date, and challenge calculations |
| `IMPLEMENTATION_ROADMAP.md` | Phases, dependencies, and definition of done |
| `CODING_STANDARDS.md` | Code quality and project conventions |
| `TESTING_STRATEGY.md` | Manual and automated test expectations |
| `AGENTS.md` | Instructions for AI coding agents working in this repository |
| `CHANGELOG.md` | Notable project changes |

## Getting started

Phases 1–7 are implemented (the React/Vite foundation, Google authentication, Cloud Firestore persistence for `profile/main`, `habits`, `dailyLogs` loaded once per session into a shared cache, and `challenges` with schema-validating and delete-denying Security Rules, Daily Tracker at `/daily-tracker`, view-only Calendar at `/calendar`, Challenges at `/challenges` and `/challenges/new`, real read-only Dashboard cards, and read-only Settings time zone; confirming the Console Rules tab matches local `firestore.rules` and Phase 7 manual browser checks remain pending). **Phase 8 (Analytics) is now in progress**: Step 8.0 architectural and product decisions are recorded in the docs ahead of Steps 8.1–8.4, while Phase 9 future modules remain scheduled after Analytics.

```bash
npm install
npm run dev          # Start local Vite dev server
npm run lint         # Run oxlint
npm test             # Run Vitest once (vitest run; excludes emulator rules tests)
npm run build        # Build production bundle to dist/
npm run preview      # Preview the production build locally
```

### Environment setup

1. Copy `.env.example` to `.env.local`.
2. Fill in the `VITE_FIREBASE_*` values from your Firebase Console Web App settings (missing or placeholder values show the `"App configuration needed"` screen).
3. Set `VITE_OWNER_UID` (optional during initial local bootstrap: in `npm run dev`, signing in before `VITE_OWNER_UID` is set shows a dev-only UID helper on `"This account doesn't have access yet"`).
4. Never commit `.env.local` or any real `.env` file.

### Setting up on a new machine

1. Clone the repository and run `npm ci`.
2. Copy `.env.example` to `.env.local`.
3. Fill in the `VITE_FIREBASE_*` values from Firebase Console > Project settings.
4. Set `VITE_OWNER_UID` to the owner UID that appears in `firestore.rules`.
5. Run `npm run dev` and sign in with Google.

### Security rules

Run Firestore Security Rules tests against the local Firestore emulator (requires Java JDK 11+ baseline, or Java 21+ for current Cloud Firestore emulator releases — re-check the current Firebase docs when installing — plus the local `firebase-tools` devDependency):

```bash
npm run test:rules
```

Before deploying rules, verify `firestore.rules` has a real owner UID instead of the placeholder, then deploy rules only:

```bash
npm run check:rules
npm run deploy:rules
```

## Product principles

1. Correct historical data is more important than impressive-looking statistics.
2. A missed scheduled habit must not be silently counted as completed.
3. Editing a habit must not rewrite its past completion history.
4. Never put secrets or privileged Firebase credentials in frontend code, and never commit `.env` files, personal email addresses, or private keys to this public repository.
5. Do not add a feature before its requirements and acceptance criteria are clear.
