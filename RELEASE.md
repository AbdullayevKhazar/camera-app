# Frame release checks

## Internal TestFlight

Use only `testflight-internal` for internal testers. It inherits production signing and store distribution, uses the preview environment and sets a private profile flag. Never set `FRAME_INTERNAL_PRO` in a shared environment. The pod compiles the override only in this profile. A verified sandbox AppTransaction for this bundle unlocks Pro without RevenueCat. If verification fails, normal access rules apply.

Restrict distribution to the internal group in App Store Connect. Verify all 22 looks, import, effects, manual and device-supported video controls. Use a separate production archive to test real entitlements and for release.

## Accounts and products

- EAS is linked. Apple rejected the original placeholder identifier. Verify registration, signing, In-App Purchase capability and App Store Connect ownership of `com.xezerabdullayev.framecamera`.
- Set production EAS variables `EXPO_PUBLIC_REVENUECAT_IOS_KEY` (public Apple SDK key only) and `EXPO_PUBLIC_PRIVACY_URL` (published HTTPS policy). Without both the app stays in free mode. No dashboard data or credentials have been configured by this work.
- Create `camera_pro_monthly` ($0.99) and `camera_pro_annual` ($3.99) in one auto-renewing subscription group and `camera_pro_lifetime` ($5.99) as a non-consumable. Verify US price points in App Store Connect. Attach all three to RevenueCat entitlement `pro` and the current offering. Configure Apple credentials and server notifications. Display prices come from StoreKit.
- Complimentary access runs seven days from RevenueCat firstSeen with no charge or enrollment. Do not configure an introductory offer for this window. Anonymous users may get new identities on reinstall. Cached access can lag refunds until refresh. Verify offline expiry, clock changes, reinstall, interrupted transactions, duplicate prevention, restore across devices, refund and renewal in sandbox. Review trial disclosures against [Apple 3.1](https://developer.apple.com/app-store/review/guidelines/) before submission.

## Native and physical verification

- Compile with the Expo SDK 58 Apple toolchain. Check Swift types, concurrency, CocoaPods resources, native view commands, device camera formats, Photos add-only permission, microphone denial, settings return, interruptions and rotation. No local native compiler or signed device test was available.
- Verify all 22 LUTs and imported 17/33/65 cubes using a reference chart. Compare intensity endpoints, preview, JPEG and decoded MOV with effects. Test orientation, front mirroring, HEVC/AAC playback, A/V sync, thermal pressure, dropped frames, low storage, long takes and simultaneous originals. Benchmark before promising 30 FPS preview or 60 FPS UI.
- Verify codec, bit depth, range and color tags for direct HLG and Apple Log recordings on supported devices. Verify unavailable formats remain hidden. Test manual controls across lenses. No calibration, HDR grading or Log LUT conversion is claimed.
- Inspect the signed archive for privacy manifests and required-reason APIs. Complete App Privacy disclosures for RevenueCat identifiers and purchase data. Verify public policy, support URL, EULA, export compliance, store screenshots, accessibility, review notes and subscription metadata. No media upload is implemented. Do not submit until reviewed.
