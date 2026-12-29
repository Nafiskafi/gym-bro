# GYM BRO Architecture

GYM BRO is a local-first, mobile-first monorepo. The mobile app supports offline manual logging, USDA-backed nutrition estimates, and optional online understanding of typed food descriptions and food photos. Notification-driven reports remain future work.

## Workspace layout

```text
apps/
  mobile/       Expo SDK 58, React Native, Expo Router, TypeScript
  api/          TypeScript + Express server boundary for future AI and data providers
packages/
  shared/       Zod schemas and types shared by mobile and API
docs/           Product roadmap and architecture decisions
```

The mobile app owns presentation, user confirmation, offline persistence, local-date grouping, and nutrition calculations. Shared schemas define domain contracts without coupling the UI to Express or a particular AI company. Optional text understanding calls its provider through one mobile interface, using an owner-supplied key held in SecureStore; the feature is consent-gated and disabled by default.

## Mobile data flow

Expo Router provides the three primary destinations: Today, History, and Settings. Reusable components and app theme tokens live outside the route tree. `expo-sqlite` is provided at the application root and initialized with numbered migrations. Food entries store their own nutrition snapshot and ingredient rows so history remains readable if an external catalogue changes. Nutrition source attribution is stored separately.

Manual logging reads a bundled catalogue generated from local USDA Foundation Foods and SR Legacy datasets, plus ingredient-based cooked-dish recipes. Nutrient values are attributed to USDA source records; recipe quantities and portion estimates remain approximate. Exact name or alias matches work offline. Full-description text understanding is only requested when enabled with consent and an owner key. Responses are validated, editable, and not added to totals until confirmed. Pending descriptions and successful normalized results are stored locally; pending entries are excluded from nutrition totals. Entries retain their local date, meal, amount, calculation method, and source identifier. History totals are recomputed from persisted entries, so edits and deletes are reflected immediately.

Photos follow the same pending → review → save path. `services/foodPhotos.ts` stores a resized JPEG in the app's private folder and `pending_food_lookups.photo_file` points to it. `services/pendingLookups.ts` holds the queue rules, and `services/lookupQueue.ts` runs the queue one at a time on app start, on return to the app, when the network returns, and on a slow retry timer. Failures are recorded on the row and shown as a status, never as a blocking alert. The queue does not run while the app is closed. The photo file is deleted once its result is saved or discarded, and leftovers are cleared on app start.

## Backend boundary

The API currently exposes only a health endpoint. The mobile text-understanding provider sends only the full typed description (up to 300 characters) and the local food ID/name list; the photo request sends one resized JPEG and the same list. The provider returns structured food names, candidate IDs, portions, confidence, alternatives, and, for unmatched foods only, estimated per-100 g nutrients. Zod validation rejects invalid IDs and implausible nutrient values. Matched-food nutrition is calculated from the local catalogue, and unmatched values are labelled as AI estimates.

## Technical risks and mitigations

- **Text-based portion uncertainty:** estimates can be wrong, so keep results editable and require user confirmation before saving.
- **Nutrition catalogue coverage:** the bundled USDA source data is attributed, but recipe and portion quantities are estimates; never present them as exact measurements.
- **Local day boundaries:** persist UTC timestamps plus the consumed local calendar date and offset/time-zone context; calculate reports deterministically from entries.
- **Mobile background scheduling:** treat notifications as reminders, not guaranteed midnight execution; regenerate missed reports from persisted entries when the app opens.
- **Offline and provider failures:** keep manual logging and cached calculations on-device; AI remains an optional online capability.
- **SQLite evolution:** version migrations transactionally and fail visibly if a database is newer than the running app.
- **Sensitive data and photos:** default to local-only history, keep the owner key in SecureStore, and require separate consent before sending typed text or photos to Google.

## Current platform baseline

The project was scaffolded from the current Expo SDK 58 tabs template. The [Expo SDK 58 reference](https://docs.expo.dev/versions/v58.0.0/) lists Android 7+ and iOS 16.4+ as the minimum OS versions. Expo's [SQLite SDK guide](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/) informed the asynchronous initialization and transactional migration approach. These are framework compatibility floors, not a promise that every device can build or run every optional native feature; confirm again when producing release builds.
