# Qevrion release checks

## Internal TestFlight

Use only `testflight-internal` for internal testers. It inherits production signing and store distribution, uses the preview environment and sets a private profile flag. Never set `FRAME_INTERNAL_PRO` in a shared environment. The pod compiles the override only in this profile. A verified sandbox AppTransaction for this bundle unlocks Pro without RevenueCat. If verification fails, normal access rules apply.

Restrict distribution to the internal group in App Store Connect. Verify all 58 bundled looks, favorites, effects, manual and device-supported video controls. Use a separate production archive to test real entitlements and for release.

## Accounts and products

- EAS is linked. Apple rejected the original placeholder identifier. Verify registration, signing, In-App Purchase capability and App Store Connect ownership of `com.xezerabdullayev.framecamera`.
- For Apple purchases set `EXPO_PUBLIC_REVENUECAT_IOS_KEY` (public Apple SDK key) and `EXPO_PUBLIC_PRIVACY_URL` (published HTTPS policy) for preview and production. Without the key, only the verified internal override can grant Pro. Without the policy URL the release purchase UI stays disabled. Never use a Test Store key in a release build.
- Follow [Qevrion setup](REVENUECAT.md) for `monthly`, `yearly`, `lifetime`, the `qevrion_pro` entitlement, the current offering, native Paywall and Customer Center. Preserve existing `pro` customers and legacy product associations. Verify Apple credentials and server notifications.
- Complimentary access runs seven days from RevenueCat firstSeen with no charge or enrollment. Do not configure an introductory offer for this window. Anonymous users may get new identities on reinstall. Cached access can lag refunds until refresh. Verify offline expiry, clock changes, reinstall, interrupted transactions, duplicate prevention, restore across devices, refund and renewal in sandbox. Review trial disclosures against [Apple 3.1](https://developer.apple.com/app-store/review/guidelines/) before submission.

## Native and physical verification

- Compile with the Expo SDK 58 Apple toolchain. Check Swift types, concurrency, CocoaPods resources, native view commands, device camera formats, Photos add-only permission, microphone denial, settings return, interruptions and rotation. No local native compiler or signed device test was available.
- Verify all 36 collection and 22 legacy LUTs using a reference chart. Compare intensity endpoints, preview, JPEG and decoded MOV with effects. Test orientation, front mirroring, HEVC/AAC playback, A/V sync, thermal pressure, dropped frames, low storage, long takes and simultaneous originals. Benchmark before promising 30 FPS preview or 60 FPS UI.
- Verify codec, bit depth, range and color tags for direct HLG and Apple Log recordings on supported devices. Verify unavailable formats remain hidden. Test manual controls across lenses. No calibration, HDR grading or Log LUT conversion is claimed.
- Inspect the signed archive for privacy manifests and required-reason APIs. Complete App Privacy disclosures for RevenueCat identifiers and purchase data. Verify public policy, support URL, EULA, export compliance, store screenshots, accessibility, review notes and subscription metadata. No media upload is implemented. Do not submit until reviewed.
