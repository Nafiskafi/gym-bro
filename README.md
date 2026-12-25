# GYM BRO

**Know what you eat.**

GYM BRO is a local-first food recognition and nutrition tracking app. This repository is currently at **Milestone 1**: the mobile shell, first-pass Today/History/Settings screens, theme preference, SQLite schema, and API/shared-package foundations are in place. Food logging, nutrition calculations, AI recognition, notifications, and reports are not implemented yet.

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

`.env.example` documents server-side settings reserved for later milestones. No AI or nutrition provider credentials are needed or used in this milestone.

Pushing a tag such as `v0.1.0-m1` builds a debug-signed ARM64 Android preview APK and attaches it to a GitHub Release. It is for testing on 64-bit Android devices only—not a Play Store or production release. Food logging, AI recognition, and reports are not implemented yet.

## Checks

```sh
npm test
npm run typecheck
npm run lint
npm run format:check
```

## Privacy and scope

There is no AI image upload, analytics, cloud sync, or photo retention in this milestone. Photo analysis will require a backend provider credential in a server-side environment; it will never be embedded in the mobile app. Nutrition values will be added only with source attribution in a later milestone.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for design boundaries and risks, and [docs/ROADMAP.md](docs/ROADMAP.md) for the staged implementation plan.
