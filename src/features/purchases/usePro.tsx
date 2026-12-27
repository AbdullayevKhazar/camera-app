import { useCallback, useEffect, useState, useRef } from 'react';
import { Alert, AppState, Linking, Modal, ScrollView } from 'react-native';
import Purchases, { type CustomerInfo, type PurchasesPackage } from 'react-native-purchases';
import RevenueCatUI, { PAYWALL_RESULT } from 'react-native-purchases-ui';
import { Action } from '@/components/ui/Action';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/AppText';
import { access, productLabel, proEntitlement } from './access';
import { requireNativeModule } from 'expo';

const engine = requireNativeModule<{ internalAccess(): Promise<boolean> }>('FrameEngine');

const testKey = __DEV__ ? process.env.EXPO_PUBLIC_REVENUECAT_TEST_KEY : undefined;
const appleKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
const testing = testKey?.startsWith('test_') === true;
const apiKey = testing ? testKey : appleKey?.startsWith('appl_') ? appleKey : undefined;
const privacy = process.env.EXPO_PUBLIC_PRIVACY_URL;
const enabled = !!apiKey && (testing || privacy?.startsWith('https://'));

let configuring: Promise<void> | undefined;
function configure() {
  if (!apiKey) throw new Error('RevenueCat key unavailable');
  const key = apiKey;
  return (configuring ??= Purchases.isConfigured()
    .then((ready) => {
      if (!ready) Purchases.configure({ apiKey: key });
    })
    .catch((error) => {
      configuring = undefined;
      throw error;
    }));
}

function paid(customer: CustomerInfo) {
  return access(
    customer.firstSeen,
    customer.requestDate,
    Date.now(),
    proEntitlement(customer.entitlements.active),
  ).paid;
}

export function usePro() {
  const [internal, setInternal] = useState<boolean>();
  useEffect(() => {
    let generation = 0;
    const check = () => {
      const request = ++generation;
      void engine.internalAccess().then(
        (allowed) => {
          if (request === generation) setInternal(allowed === true);
        },
        () => {
          if (request === generation) setInternal(false);
        },
      );
    };
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      generation++;
      sub.remove();
    };
  }, []);
  const [info, setInfo] = useState<CustomerInfo>();
  const [offers, setOffers] = useState<PurchasesPackage[]>([]);
  const [visible, show] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [now, tick] = useState(Date.now);
  const accept = useCallback((customer: CustomerInfo) => {
    setInfo((old) =>
      old && Date.parse(old.requestDate) > Date.parse(customer.requestDate) ? old : customer,
    );
    tick(Date.now());
  }, []);
  useEffect(() => {
    if (internal !== false || !apiKey) return;
    let alive = true;
    function update(customer: CustomerInfo) {
      if (alive) accept(customer);
    }
    async function refresh() {
      if (!apiKey) return;
      try {
        await configure();
        if (alive) update(await Purchases.getCustomerInfo());
      } catch {
        /* Keep cached entitlements when offline. */
      }
    }
    Purchases.addCustomerInfoUpdateListener(update);
    void refresh();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        tick(Date.now());
        void refresh();
      }
    });
    const timer = setInterval(() => tick(Date.now()), 30000);
    const sync = setInterval(() => {
      if (AppState.currentState === 'active') void refresh();
    }, 300000);
    return () => {
      alive = false;
      clearInterval(sync);
      clearInterval(timer);
      sub.remove();
      Purchases.removeCustomerInfoUpdateListener(update);
    };
  }, [internal, accept]);
  const state = access(
    info?.firstSeen ?? '',
    info?.requestDate ?? '',
    now,
    proEntitlement(info?.entitlements.active),
  );
  const proUntil = internal === true ? Number.MAX_SAFE_INTEGER : state.until;
  useEffect(() => {
    if (!proUntil || proUntil === Number.MAX_SAFE_INTEGER) return;
    // The periodic refresh may run after a trial or subscription expires.
    const timer = setTimeout(
      () => tick(Date.now()),
      Math.min(2_147_483_647, Math.max(0, proUntil - Date.now())),
    );
    return () => clearTimeout(timer);
  }, [proUntil, now]);
  const transact = useCallback(
    async (pack?: PurchasesPackage) => {
      if (lock.current || (pack && state.paid)) return;
      lock.current = true;
      setBusy(true);
      try {
        await configure();
        let customer: CustomerInfo;
        if (pack) {
          const latest = await Purchases.getCustomerInfo();
          customer = paid(latest) ? latest : (await Purchases.purchasePackage(pack)).customerInfo;
        } else customer = await Purchases.restorePurchases();
        accept(customer);
        if (paid(customer)) show(false);
        else Alert.alert(pack ? 'Purchase pending' : 'No active purchases found');
      } catch (error) {
        if (!(error as { userCancelled?: boolean }).userCancelled)
          Alert.alert('Store unavailable', 'Please try again later.');
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [state.paid, accept],
  );
  function link(url: string) {
    void Linking.openURL(url).catch(() => Alert.alert('Could not open link'));
  }
  const requestPro = useCallback(async () => {
    if (lock.current) return;
    if (internal !== false || !enabled) {
      Alert.alert('Pro required', 'Choose Original or a free look to capture without Pro.');
      return;
    }
    lock.current = true;
    setBusy(true);
    setOffers([]);
    try {
      await configure();
      const latest = await Purchases.getCustomerInfo();
      accept(latest);
      if (paid(latest)) {
        await RevenueCatUI.presentCustomerCenter();
        accept(await Purchases.getCustomerInfo());
        return;
      }
      const offering = (await Purchases.getOfferings()).current;
      const approved =
        offering?.availablePackages.filter((p) => productLabel(p.product.identifier)) ?? [];
      setOffers(approved);
      if (!offering || !approved.length || approved.length !== offering.availablePackages.length) {
        show(true);
        return;
      }
      const result = await RevenueCatUI.presentPaywall({ offering, displayCloseButton: true });
      if (result === PAYWALL_RESULT.ERROR || result === PAYWALL_RESULT.NOT_PRESENTED) {
        show(true);
        return;
      }
      if (result === PAYWALL_RESULT.PURCHASED || result === PAYWALL_RESULT.RESTORED) {
        const customer = await Purchases.getCustomerInfo();
        accept(customer);
        if (!paid(customer))
          Alert.alert('Pro access pending', 'Check your connection or restore purchases.');
      }
    } catch (error) {
      if (!(error as { userCancelled?: boolean })?.userCancelled) show(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, [internal, accept]);
  const panel =
    internal === false && enabled ? (
      <Action
        label={state.paid ? 'Pro' : state.days ? 'Pro · ' + state.days + 'd' : 'Unlock Pro'}
        onPress={requestPro}
      />
    ) : null;
  const paywall =
    internal === false && enabled ? (
      <Modal
        visible={visible}
        onRequestClose={() => show(false)}
        animationType="slide"
        presentationStyle="pageSheet"
      >
        <Screen>
          <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }}>
            <Action label="Close" onPress={() => show(false)} disabled={busy} />
            <AppText variant="title">Qevrion Pro</AppText>
            <AppText variant="body">
              Preview all looks for free. Pro unlocks capture with locked looks, film effects and
              manual controls.
            </AppText>
            <AppText variant="body">
              {state.paid
                ? 'Pro is active.'
                : state.days
                  ? 'Seven complimentary days from first connection. No subscription or automatic charge. ' +
                    state.days +
                    ' days remaining.'
                  : 'Monthly and annual plans renew automatically until cancelled. Lifetime is a one-time purchase.'}
            </AppText>
            {!state.paid && (
              <>
                <AppText variant="body">
                  Purchasing starts paid access immediately. Subscriptions renew at the displayed
                  price per month or year until cancelled in Apple settings at least 24 hours before
                  renewal.
                </AppText>
                {!offers.length && (
                  <AppText variant="body">Offers unavailable. Check your connection.</AppText>
                )}
                {offers.map((p) => (
                  <Action
                    key={p.identifier}
                    label={productLabel(p.product.identifier) + ' · ' + p.product.priceString}
                    onPress={() => void transact(p)}
                    disabled={busy}
                  />
                ))}
              </>
            )}
            <Action label="Restore purchases" disabled={busy} onPress={() => void transact()} />
            <Action
              label="Manage subscriptions"
              onPress={() => link('https://apps.apple.com/account/subscriptions')}
            />
            {privacy?.startsWith('https://') && (
              <Action label="Privacy" onPress={() => link(privacy)} />
            )}
            <Action
              label="Terms of use"
              onPress={() =>
                link('https://www.apple.com/legal/internet-services/itunes/dev/stdeula/')
              }
            />
          </ScrollView>
        </Screen>
      </Modal>
    ) : null;
  return { panel, paywall, requestPro, proUntil, pro: internal === true || state.enabled };
}
