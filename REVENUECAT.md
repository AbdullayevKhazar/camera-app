# Qevrion subscriptions in Frame

Qevrion retains the existing EAS project and bundle ID `com.xezerabdullayev.framecamera`. The complete React Native implementation lives in [usePro.tsx](src/features/purchases/usePro.tsx) and [access.ts](src/features/purchases/access.ts). [CameraScreen.tsx](src/features/camera/CameraScreen.tsx) mounts the hook once and uses its access deadline at capture time.

## 1. Install the matching npm packages

```sh
npm install --save --save-exact react-native-purchases@11.1.1 react-native-purchases-ui@11.1.1
```

This is already applied. Use `npm ci` for a fresh checkout. Use an iOS development client rebuilt with both native modules. Metro alone cannot add RNPaywalls. See [RevenueCat installation](https://www.revenuecat.com/docs/getting-started/installation/reactnative).

## 2. Configure the products and entitlement

Use the existing RevenueCat project containing Frame's Apple app and customer history. Confirm the Test Store belongs to that project. An unrelated RevenueCat project will not automatically carry prior customers over.

| Product ID | Apple type               | RevenueCat package |
| ---------- | ------------------------ | ------------------ |
| `monthly`  | Auto-renewing, one month | Monthly            |
| `yearly`   | Auto-renewing, one year  | Annual             |
| `lifetime` | Non-consumable           | Lifetime           |

Create the three IDs in Test Store. For Apple, configure the matching products in App Store Connect, with monthly and yearly in the same subscription group. Complete pricing, localization, availability, agreements and Apple credentials, then import them into RevenueCat. Attach all three products from each store to `qevrion_pro`. Preserve existing `pro` associations and the old `camera_pro_*` products for prior customers. Keep subscription pricing in the store.

Create or update the current offering with the three standard packages. Map each to the corresponding product in each store. Publish a [RevenueCat Paywall](https://www.revenuecat.com/docs/tools/paywalls) with localized prices, billing periods, renewal disclosures, a close button, Restore Purchases, privacy and terms links. Check targeting returns the intended current offering. Configure [Customer Center](https://www.revenuecat.com/docs/tools/customer-center) for subscription management, restore and support. No remote dashboard changes were made by this integration.

## 3. Choose the correct environment

- Local debug uses the supplied Test Store public key in the ignored `.env.local` variable `EXPO_PUBLIC_REVENUECAT_TEST_KEY`. Restart Metro after changing keys. Clear this variable to exercise the Apple SDK key in development. Keep separate development installs for distinct stores.
- Release builds ignore the test variable. Set `EXPO_PUBLIC_REVENUECAT_IOS_KEY` to the app's public `appl_` key and `EXPO_PUBLIC_PRIVACY_URL` to the published HTTPS policy in EAS preview and production for Apple purchases. Public variables ship with the app. Keep private keys out of them.
- The [Test Store release restriction](https://www.revenuecat.com/docs/test-and-launch/sandbox/test-store) applies to TestFlight too. Verified sandbox transactions in the internal profile bypass RevenueCat intentionally. Use a separate production-profile sandbox build to test real Apple purchasing and expiry without this grant.

## 4. Use the existing hook

This standalone example can replace the camera consumer in an isolated development screen. Mount one owner of the hook.

```tsx
import { Button, Text, View } from 'react-native';
import { usePro } from '@/features/purchases/usePro';

export function SubscriptionExample() {
  const { pro, panel, paywall, requestPro } = usePro();
  return (
    <View>
      <Text>{pro ? 'Pro access active' : 'Free access'}</Text>
      {panel}
      {!pro && <Button title="View plans" onPress={() => void requestPro()} />}
      {paywall}
    </View>
  );
}
```

The hook configures the SDK once, retrieves `getCustomerInfo()`, registers and removes the update listener, refreshes on foreground and ignores older responses. It uses the longest valid active grant from `qevrion_pro` and `pro`, including lifetime. The existing seven complimentary days from first connection and verified internal access are separate from paid status. Preserve the existing anonymous RevenueCat identity. If accounts are introduced later, plan customer linking and restore policy first.

The paid action opens Customer Center. For unpaid users, the hook checks the current offering before presenting the native paywall. Purchases and restores refresh CustomerInfo. Access depends on the entitlement. Cancellation leaves access unchanged. A transaction lock prevents double taps. The fallback sheet offers explicit restore, Apple subscription management and direct `purchasePackage` for recognized packages with store-provided prices.

## 5. Verify on a device

Test cancel, duplicate taps, missing offering, interrupted purchase, each product, restore, offline cached access, expiration, refund and lifetime. Verify legacy users keep access, the internal grant requires the correct sandbox app, premium capture respects the deadline and an active recording can still finish. Confirm the archive contains all 58 LUTs and the native paywall pods.
