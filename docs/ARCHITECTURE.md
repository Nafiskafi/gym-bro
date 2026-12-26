# GYM BRO Architecture

GYM BRO is a local-first, mobile-first monorepo. The current mobile app supports offline manual logging and date-based summaries. Image analysis and notification-driven reports remain future work.

## Workspace layout

```text
apps/
  mobile/       Expo SDK 58, React Native, Expo Router, TypeScript
  api/          TypeScript + Express server boundary for future AI and data providers
packages/
  shared/       Zod schemas and types shared by mobile and API
docs/           Product roadmap and architecture decisions
```

The mobile app owns presentation, user confirmation, offline persistence, local-date grouping, and nutrition calculations. The API owns external provider credentials and future AI/provider requests. Shared schemas define transport and domain contracts without coupling the UI to Express or a particular AI company.

## Mobile data flow

Expo Router provides the three primary destinations: Today, History, and Settings. Reusable components and app theme tokens live outside the route tree. `expo-sqlite` is provided at the application root and initialized with numbered migrations. Food entries store their own nutrition snapshot and ingredient rows so history remains readable if an external catalogue changes. Nutrition source attribution is stored separately.

Manual logging reads a small built-in catalogue and stores per-entry nutrient snapshots in SQLite. Starter values are explicitly marked as approximate; they are not represented as verified USDA values. Entries retain their local date, time-zone name/offset, meal, amount, calculation method, and source identifier. History totals are recomputed from persisted entries, so edits and deletes are reflected immediately. The schema also reserves tables for ingredient breakdowns, saved foods/meals, daily reports, and preferences. Photo files are not retained.

## Backend boundary

The API currently exposes only a health endpoint. Later milestones will add authenticated, validated endpoints around `FoodVisionProvider` and `NutritionDataProvider`. AI will identify foods and estimate uncertain portions; the app/backend nutrition engine will calculate totals from attributed nutrient records instead of accepting model-generated calorie totals.

Provider credentials belong only in server environment variables. No credential is bundled in the app. Image requests will be temporary and excluded from request logs by default.

## Technical risks and mitigations

- **Photo-based portion uncertainty:** represent ranges and confidence, make estimates editable, and require user confirmation before saving.
- **Nutrition catalogue coverage:** the small starter list is an unverified estimate set. Replace or augment it with a licensed or attributed provider before presenting values as verified; never silently relabel estimates as authoritative.
- **Local day boundaries:** persist UTC timestamps plus the consumed local calendar date and offset/time-zone context; calculate reports deterministically from entries.
- **Mobile background scheduling:** treat notifications as reminders, not guaranteed midnight execution; regenerate missed reports from persisted entries when the app opens.
- **Offline and provider failures:** keep manual logging and cached calculations on-device; AI remains an optional online capability.
- **SQLite evolution:** version migrations transactionally and fail visibly if a database is newer than the running app.
- **Sensitive data and photos:** default to local-only history and no retained photos; upload only when a user requests analysis and disclose that external processing.

## Current platform baseline

The project was scaffolded from the current Expo SDK 58 tabs template. The [Expo SDK 58 reference](https://docs.expo.dev/versions/v58.0.0/) lists Android 7+ and iOS 16.4+ as the minimum OS versions. Expo's [SQLite SDK guide](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/) informed the asynchronous initialization and transactional migration approach. These are framework compatibility floors, not a promise that every device can build or run every optional native feature; confirm again when producing release builds.
