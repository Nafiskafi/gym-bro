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
- [ ] Natural-language multi-food entry

## Milestone 3 — Nutrition database

- [ ] Provider abstraction and verified, attributed catalogue records
- [x] Small starter catalogue for common South Asian and international foods (rough estimates only)
- Portion conversions and ingredient-based nutrient calculations
- Tests for nutrient and serving calculations, including double-count prevention

## Milestone 4 — AI food recognition

- Camera and gallery selection with explicit upload disclosure
- Secure, authenticated API and modular vision provider
- Structured detection, confidence, plausible quantity ranges, and uncertainty handling
- Editable confirmation screen before an entry is saved

## Milestone 5 — Daily reporting

- [x] Deterministic local-date daily totals and meal summaries
- [ ] Daily report snapshots and configured local notifications
- Detailed nutrient and ingredient breakdowns
- Historical reports and configurable local notifications
- Recovery for reports missed while the app was not running

## Milestone 6 — Quality and optimization

- Device and screen-size testing, accessibility, and error-state polish
- Image, database, and low-end Android performance work
- iOS compatibility and regression coverage

## Milestone 7 — Production preparation

- Production authentication and provider configuration
- Privacy, security, and data export/deletion review
- Android installable and store-ready builds; iOS build configuration
- Release and operational documentation
