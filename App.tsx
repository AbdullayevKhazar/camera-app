import { isRunningInExpoGo, requireOptionalNativeModule } from 'expo';
import { lazy, Suspense } from 'react';
import { StatusBar, TurboModuleRegistry } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { EntryScreen } from '@/features/entry/EntryScreen';

// VisionCamera initializes Nitro at import time, before React can render a fallback.
const CameraRoot = lazy(() => import('@/features/camera/CameraRoot'));
const expoGo = isRunningInExpoGo();
const needsBuild =
  expoGo ||
  TurboModuleRegistry.get('NitroModules') == null ||
  requireOptionalNativeModule('FrameThumbnail') == null ||
  typeof requireOptionalNativeModule<{ internalAccess?: unknown }>('FrameEngine')
    ?.internalAccess !== 'function';

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar barStyle="light-content" />
      {needsBuild ? (
        <EntryScreen
          message={
            expoGo
              ? 'Expo Go cannot run this camera. Open the installed Frame app.'
              : 'The native camera engine is missing. Install an updated Frame build.'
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
