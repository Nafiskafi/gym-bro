# GYM BRO

**Know what you eat.**

GYM BRO is a local-first nutrition tracking app. It supports an offline USDA-backed food catalogue, casual food entry in English, Banglish, and Bangla, editable portions, meal categorization, daily totals, history, CSV sharing, and local history deletion. Unknown typed descriptions can optionally be understood by Gemini when the owner supplies a Google AI Studio key and explicitly enables online lookup.

Food photos can be analysed the same way. A photo taken offline is stored on the phone and finishes by itself the next time the app is open with internet; the result is reviewed before anything is counted.

The local catalogue contains USDA Foundation Foods and SR Legacy records plus ingredient-based cooked-dish recipes. All calorie and macro values are **estimates**; cooked recipes and portions can vary, and the UI identifies AI-generated values separately. Typed food descriptions and food photos are sent to Google only with the owner's key, and each needs its own consent.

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

`.env.example` documents server-side settings reserved for future backend integration. No AI or nutrition provider credentials are needed for offline logging.

Pushing a tag such as `v0.4.1-m4` builds a debug-signed ARM64 Android preview APK and attaches it to a GitHub prerelease. It is for testing on 64-bit Android devices only—not a Play Store or production release. The APK can be installed from the GitHub prerelease assets; allow installation from the browser or file manager when Android asks.

## Checks

```sh
npm test
npm run typecheck
npm run lint
npm run format:check
```

## Privacy and scope

There is no analytics or cloud sync. Typed-food understanding and photo analysis are optional and off by default. After separate consent, typed food text or the food photo is sent to Google using the owner's key. Photos are resized and stripped of location data before they are sent, kept only until their result is saved or discarded, and never added to the gallery. The key is stored with Expo SecureStore, not in the repository or SQLite. Nutrition and portion values are estimates and are not medical advice.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for design boundaries and risks, [docs/ROADMAP.md](docs/ROADMAP.md) for the staged implementation plan, [docs/PHASE1_RECIPES.md](docs/PHASE1_RECIPES.md) for owner-reviewable recipe estimates, and [docs/PHASE2_MANUAL_TESTS.md](docs/PHASE2_MANUAL_TESTS.md) for device testing.
