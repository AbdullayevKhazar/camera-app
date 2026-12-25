# Camera project

## Phase 01 · Foundation complete

- Initialized the iPhone app with Expo 58.1.4, React Native 0.88.2, React 19.3, strict TypeScript and npm. Keep screens and logic in `src/features`, shared views in `src/components` and tokens in `src/theme`.
- Use Node 22.23.3 from `.nvmrc` to match the [Expo SDK 58 iOS image](https://docs.expo.dev/build-reference/infrastructure/). Windows has 22.16.0. ESLint 10 cache packages require at least 22.18 on Node 22. Use TypeScript and Hooks rules while Expo's React and import plugins require ESLint 9.
- Run `npm ci` on a fresh checkout. Use `npm start` with a signed Expo development client installed.

## Implementation status

- Phase 02 added device discovery, permissions and Photos saving. Expo Go lacks the native packages. Startup now checks for Nitro and FrameEngine. No development build is required to continue editing.
- Phase 03 added a local Swift Expo view with AVFoundation, Metal and Core Image for SDR preview and JPEG output. VisionCamera supplies permissions and device IDs. The native cache accepts 17³, 33³ and 65³ unit-domain .cube files.
- Phase 04 added a look carousel, adjustments, haptics, shutter feedback and comparison. Visible look thumbnails sample at most twice per second while cool and idle.
- Phase 05 generated 22 original 33³ looks with `node scripts/looks.mjs`. See assets/luts/README.md.
- Phase 06 added HEVC/AAC export and optional second ungraded recording. The second stream is encoded separately. Photos can preserve the original capture.
- Phase 07 added physical lens selection, supported SDR resolutions and rates, flash, torch, EV, ISO, shutter, focus and white balance. Native Apple Log ProRes and HLG HEVC modes bypass SDR processing. Codec availability is checked at mode entry.
- Phase 08 added ten adjustable effects, including stochastic grain and spatial halation and bloom.
- Phase 09 added RevenueCat purchases, restore, expiry and a complimentary access window from server firstSeen. The free tier includes basic photo and video plus two looks.
- Phase 10 added thermal preview throttling, an app icon, EAS production versioning and tests. This is an uncompiled release candidate. No builds or submissions were run.

## Internal TestFlight

Added the store-distributed testflight-internal profile, pre-install and pod guards, and a native StoreKit sandbox check. Production retains RevenueCat access rules. See RELEASE.md for device checks.

## Verification and blockers

Local checks cover TypeScript, ESLint, access separation, LUT integrity, Expo Doctor, dependency versions, iOS configuration, autolinking and Metro export. Windows syntax parsing covers seven Swift files only. See [release checks](RELEASE.md) for native, device, service and store requirements. Production readiness is unverified.
