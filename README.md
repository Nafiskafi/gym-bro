# GYM BRO

**Know what you eat.**

GYM BRO is a local-first nutrition tracking app. The current build supports offline manual food search, portion-based macro estimates, meal categorization, editing/removing entries, daily totals, date-based history, CSV sharing, and local history deletion. The Android app uses SQLite and does not require an account or provider keys for those workflows.

The starter food catalogue is intentionally small. Its calorie and macro values are **rough GYM BRO estimates**, not verified nutrition database records; the UI and export identify them as estimates. Image recognition, custom foods, natural-language multi-food entry, richer detailed reports, notifications, verified nutrition-provider integration, and production authentication are not included yet.

## Requirements

- Node.js 22.12+ (Node.js 26.13.1 was used for initial setup)
- npm 10+
- For Android device testing: Expo Go compatible with this SDK, or Android Studio/Android SDK for a development build
- For local iOS simulator builds: macOS with Xcode; a physical iPhone can use Expo Go

Expo SDK 58's [documented OS minimums](https://docs.expo.dev/versions/v58.0.0/) are Android 7+ and iOS 16.4+. A computer running macOS is required to build for the iOS simulator.

## Install and run

```sh
npm install
npm run start
```

Use the Expo terminal menu to open Android, iOS, or web. For an Android phone, install Expo Go, connect the phone and development computer to the same Wi-Fi network, run `npm run start`, then scan the QR code using Expo Go. If the network blocks local device discovery, run `npm run start:tunnel` instead.

The API workspace currently contains a health endpoint only (it listens on port 3000 by default):

```sh
npm run api:dev
```

`.env.example` documents server-side settings reserved for future provider integration. No AI or nutrition provider credentials are needed for offline manual logging.

Pushing a tag such as `v0.2.0-m2` builds a debug-signed ARM64 Android preview APK and attaches it to a GitHub prerelease. It is for testing on 64-bit Android devices only—not a Play Store or production release. The APK can be installed from the GitHub prerelease assets; allow installation from the browser or file manager when Android asks.

## Checks

```sh
npm test
npm run typecheck
npm run lint
npm run format:check
```

## Privacy and scope

There is no AI image upload, analytics, or cloud sync. Photos are not retained. Future photo analysis will require a backend provider credential in a server-side environment; it will never be embedded in the mobile app. Starter nutrition values are estimates and are not medical advice.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for design boundaries and risks, and [docs/ROADMAP.md](docs/ROADMAP.md) for the staged implementation plan.
