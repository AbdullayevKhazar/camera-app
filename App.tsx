import { isRunningInExpoGo, requireOptionalNativeModule } from 'expo';
import { lazy, Suspense } from 'react';
import { Platform, StatusBar, TurboModuleRegistry } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { cameraClientCompatible } from '@/features/camera/frameCompatibility';
import { EntryScreen } from '@/features/entry/EntryScreen';

// VisionCamera initializes Nitro at import time, before React can render a fallback.
const CameraRoot = lazy(() => import('@/features/camera/CameraRoot'));
const NativeUIExample =
  __DEV__ && process.env.EXPO_PUBLIC_NATIVE_UI_EXAMPLE === 'recording'
    ? lazy(() => import('@/components/native/RecordingShowcase'))
    : __DEV__ && process.env.EXPO_PUBLIC_NATIVE_UI_EXAMPLE === 'focus'
      ? lazy(() => import('@/components/native/FocusShowcase'))
      : __DEV__ && process.env.EXPO_PUBLIC_NATIVE_UI_EXAMPLE === 'zoom'
        ? lazy(() => import('@/components/native/ZoomShowcase'))
        : __DEV__ && process.env.EXPO_PUBLIC_NATIVE_UI_EXAMPLE === 'shutter'
          ? lazy(() => import('@/components/native/ShutterShowcase'))
          : __DEV__ && process.env.EXPO_PUBLIC_NATIVE_UI_EXAMPLE === 'motion'
            ? lazy(() => import('@/components/native/MotionShowcase'))
            : __DEV__ && process.env.EXPO_PUBLIC_NATIVE_UI_EXAMPLE === 'surfaces'
              ? lazy(() => import('@/components/native/SurfaceShowcase'))
              : __DEV__ && process.env.EXPO_PUBLIC_NATIVE_UI_EXAMPLE === 'buttons'
                ? lazy(() => import('@/components/native/ButtonShowcase'))
                : __DEV__ && process.env.EXPO_PUBLIC_NATIVE_UI_EXAMPLE === '1'
                  ? lazy(() => import('@/components/native/NativeUIExample'))
                  : null;
const expoGo = isRunningInExpoGo();
const needsBuild =
  expoGo ||
  Platform.OS !== 'ios' ||
  !cameraClientCompatible(
    () => TurboModuleRegistry.get('NitroModules') != null,
    requireOptionalNativeModule,
  );

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar barStyle="light-content" />
      {NativeUIExample ? (
        Platform.OS === 'ios' &&
        requireOptionalNativeModule('ExpoUI') &&
        requireOptionalNativeModule('SymbolModule') ? (
          <Suspense fallback={<Screen />}>
            <NativeUIExample />
          </Suspense>
        ) : (
          <EntryScreen message="The native UI check requires an updated iOS development build." />
        )
      ) : needsBuild ? (
        <EntryScreen
          message={
            expoGo
              ? 'Expo Go cannot run this camera. Open the installed Qevrion app.'
              : 'Camera rebuild required. This app version needs a newer native camera engine. Install the latest Qevrion iOS build, or rebuild your development client.'
          }
        />
      ) : (
        <Suspense fallback={<Screen />}>
          <CameraRoot />
        </Suspense>
      )}
    </SafeAreaProvider>
  );
}
