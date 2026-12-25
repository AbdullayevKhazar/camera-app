import { useCallback, useEffect, useState, useRef } from 'react';
import { Alert, AppState, Linking, Modal, ScrollView } from 'react-native';
import Purchases, { type CustomerInfo, type PurchasesPackage } from 'react-native-purchases';
import { Action } from '@/components/ui/Action';
import { Screen } from '@/components/ui/Screen';
import { AppText } from '@/components/ui/AppText';
import { access, products } from './access';
import { requireNativeModule } from 'expo';

const engine = requireNativeModule<{ internalAccess(): Promise<boolean> }>('FrameEngine');

const apiKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
const privacy = process.env.EXPO_PUBLIC_PRIVACY_URL;
const enabled = apiKey?.startsWith('appl_') && privacy?.startsWith('https://');
export function usePro() {
  const [internal, setInternal] = useState<boolean>();
  useEffect(() => {
    let mounted = true;
    const check = () => {
      void engine.internalAccess().then(
        (allowed) => {
          if (mounted) setInternal(allowed === true);
        },
        () => {
          if (mounted) setInternal(false);
        },
      );
    };
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);
  const [info, setInfo] = useState<CustomerInfo>();
  const [offers, setOffers] = useState<PurchasesPackage[]>([]);
  const [visible, show] = useState(false);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (internal !== false || !enabled || !apiKey) return;
    let alive = true;
    function update(customer: CustomerInfo) {
      if (alive) {
        setInfo((old) =>
          old && Date.parse(old.requestDate) > Date.parse(customer.requestDate) ? old : customer,
        );
        tick(Date.now());
      }
    }
    async function refresh() {
      if (!apiKey) return;
      try {
        if (!(await Purchases.isConfigured())) Purchases.configure({ apiKey });
        update(await Purchases.getCustomerInfo());
        const current = (await Purchases.getOfferings()).current;
        if (alive)
          setOffers(
            current?.availablePackages.filter((p) =>
              Object.hasOwn(products, p.product.identifier),
            ) ?? [],
          );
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
  }, [internal]);
  const state = access(
    info?.firstSeen ?? '',
    info?.requestDate ?? '',
    now,
    info?.entitlements.active.pro,
  );
  const transact = useCallback(
    async (pack?: PurchasesPackage) => {
      if (lock.current || (pack && state.paid)) return;
      lock.current = true;
      setBusy(true);
      try {
        let customer: CustomerInfo;
        if (pack) {
          const latest = await Purchases.getCustomerInfo();
          customer = latest.entitlements.active.pro
            ? latest
            : (await Purchases.purchasePackage(pack)).customerInfo;
        } else customer = await Purchases.restorePurchases();
        setInfo(customer);
        tick(Date.now());
        if (customer.entitlements.active.pro) show(false);
        else Alert.alert(pack ? 'Purchase pending' : 'No active purchases found');
      } catch (error) {
        if (!(error as { userCancelled?: boolean }).userCancelled)
          Alert.alert('Store unavailable', 'Please try again later.');
      } finally {
        lock.current = false;
        setBusy(false);
      }
    },
    [state.paid],
  );
  function link(url: string) {
    void Linking.openURL(url).catch(() => Alert.alert('Could not open link'));
  }
  const panel =
    internal === false && enabled && privacy ? (
      <>
        <Action
          label={state.paid ? 'Pro' : state.days ? 'Pro · ' + state.days + 'd' : 'Unlock Pro'}
          onPress={() => show(true)}
        />
        <Modal
          visible={visible}
          onRequestClose={() => show(false)}
          animationType="slide"
          presentationStyle="pageSheet"
        >
          <Screen>
            <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }}>
              <Action label="Close" onPress={() => show(false)} disabled={busy} />
              <AppText variant="title">Frame Pro</AppText>
              <AppText variant="body">
                Looks, custom LUTs, film effects and manual controls. Basic photos and videos stay
                free.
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
                    price per month or year until cancelled in Apple settings at least 24 hours
                    before renewal.
                  </AppText>
                  {!offers.length && (
                    <AppText variant="body">Offers unavailable. Check your connection.</AppText>
                  )}
                  {offers.map((p) => (
                    <Action
                      key={p.identifier}
                      label={
                        products[p.product.identifier as keyof typeof products] +
                        ' · ' +
                        p.product.priceString
                      }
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
              <Action label="Privacy" onPress={() => link(privacy)} />
              <Action
                label="Terms of use"
                onPress={() =>
                  link('https://www.apple.com/legal/internet-services/itunes/dev/stdeula/')
                }
              />
            </ScrollView>
          </Screen>
        </Modal>
      </>
    ) : null;
  return { panel, pro: internal === true || state.enabled };
}
