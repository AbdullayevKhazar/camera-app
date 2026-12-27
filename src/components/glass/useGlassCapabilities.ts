import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { createContext, useContext, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { glassMaterial, supportsLiquidGlass } from './glassCapabilities';

const available = supportsLiquidGlass(Platform.OS, Platform.Version, {
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
});

// Share one native listener per preference across independent surfaces and rows.
function reductionStore(event: 'reduceTransparencyChanged' | 'reduceMotionChanged') {
  const listeners = new Set<() => void>();
  let reduced = true;
  let dispose: (() => void) | undefined;
  function update(value: boolean) {
    reduced = value;
    listeners.forEach((listener) => listener());
  }
  function subscribe(listener: () => void) {
    listeners.add(listener);
    const transparency = event === 'reduceTransparencyChanged';
    if (listeners.size === 1 && (!transparency || Platform.OS === 'ios')) {
      let initial = true;
      const subscription = AccessibilityInfo.addEventListener(event, (enabled) => {
        initial = false;
        update(enabled);
      });
      const preference = transparency
        ? AccessibilityInfo.isReduceTransparencyEnabled()
        : AccessibilityInfo.isReduceMotionEnabled();
      void preference.then(
        (enabled) => {
          if (initial) update(enabled);
        },
        () => {
          /* Keep the conservative default. */
        },
      );
      dispose = () => {
        initial = false;
        subscription.remove();
      };
    }
    return () => {
      listeners.delete(listener);
      if (!listeners.size) {
        dispose?.();
        dispose = undefined;
        reduced = true;
      }
    };
  }
  return { subscribe, snapshot: () => reduced };
}

const transparency = reductionStore('reduceTransparencyChanged');
const motion = reductionStore('reduceMotionChanged');

// A subtree can opt into less motion, never override a system restriction.
export const ReduceMotion = createContext(false);

export function useMotionPreference() {
  const requested = useContext(ReduceMotion);
  const system = useSyncExternalStore(motion.subscribe, motion.snapshot, () => true);
  return requested || system;
}

export function useGlassCapabilities() {
  const reduceTransparency = useSyncExternalStore(
    transparency.subscribe,
    transparency.snapshot,
    () => true,
  );
  const reduceMotion = useMotionPreference();
  return {
    available,
    reduceTransparency,
    reduceMotion,
    material: glassMaterial(available, reduceTransparency, reduceMotion),
  };
}
