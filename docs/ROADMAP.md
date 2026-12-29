# GYM BRO Roadmap

## Milestone 1 — Foundation and design

- [x] Expo SDK 58, React Native, TypeScript, Expo Router, npm workspaces
- [x] Today, History, and Settings navigation and first-pass mobile UI
- [x] Reusable theme tokens and persisted light/dark/system preference
- [x] Versioned SQLite schema for future logging and reporting
- [x] Backend and shared-schema workspace foundations
- [x] Architecture documentation, roadmap, and focused migration tests
- [ ] Run on a physical Android device or emulator (requires a local device/runtime)

## Milestone 2 — Manual food logging

- [x] Offline food search and editable gram quantities
- [x] Meal categories, daily timeline, editing and deleting
- [x] SQLite persistence and recomputed daily totals
- [x] Date-based history, CSV sharing, local history deletion
- [ ] Custom foods and saved meals
- [x] Exact casual food names and quantities for fast offline entry

## Milestone 3 — Nutrition database

- [x] Local USDA Foundation Foods and SR Legacy records with source attribution
- [x] Cooked South Asian dishes calculated from ingredient recipes
- [x] Portion conversions and ingredient-based nutrient calculations
- [x] Tests for nutrient and serving calculations, including double-count prevention

## Milestone 4 — Typed description understanding

- [x] Optional consent-gated understanding of full typed descriptions
- [x] Owner key in SecureStore and a provider interface that can be replaced
- [x] Structured, validated results, cached descriptions, and pending confirmation
- [x] Mocked provider tests and a manual device checklist

## Milestone 5 — Photo analysis

- [x] Consent-gated Gemini photo analysis with the owner's key, reviewed before saving
- [x] Offline queue that finishes by itself when the app is open with internet
- [ ] Accuracy check with real meals on a physical phone

On-device analysis was dropped: its 4.1 GB model does not fit the target phone (4 GB RAM).

## Milestone 6 — Daily reporting

- [x] Deterministic local-date daily totals and meal summaries
- [ ] Daily report snapshots and configured local notifications
- Detailed nutrient and ingredient breakdowns
- Historical reports and configurable local notifications
- Recovery for reports missed while the app was not running

## Milestone 7 — Quality and optimization

- Device and screen-size testing, accessibility, and error-state polish
- Image, database, and low-end Android performance work
- iOS compatibility and regression coverage

## Milestone 8 — Production preparation

- Production authentication and provider configuration
- Privacy, security, and data export/deletion review
- Android installable and store-ready builds; iOS build configuration
- Release and operational documentation
