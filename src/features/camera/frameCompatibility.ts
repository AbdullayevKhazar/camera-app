// Keep this module free of runtime camera imports. Reading the native contract
// must be safe even when the installed client predates FrameEngine.
import type { Engine } from './CameraPreview';

// Version 3 accepts only bundled LUT stems in look and thumbnail requests.
const apiVersion = 3;
const requiredCapabilities = [
  'sessionState',
  'lookRequests',
  'recordingIDs',
  'mediaRecovery',
  'zoomSnapshots',
  'focusMetering',
  'controlReadback',
  'captureAccess',
] as const;
const moduleMethods = ['internalAccess', 'pendingMedia', 'saveMedia', 'discardMedia'] as const;
const viewMethods = [
  'look',
  'zoom',
  'adjust',
  'focusLock',
  'mode',
  'startRecording',
  'stopRecording',
  'snap',
] as const satisfies readonly (keyof Engine)[];

function hasMethods(value: unknown, methods: readonly string[]) {
  return (
    value !== null &&
    typeof value === 'object' &&
    methods.every((name) => typeof (value as Record<string, unknown>)[name] === 'function')
  );
}

export function supportsFrameEngine(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false;
  const engine = value as {
    apiVersion?: unknown;
    capabilities?: unknown;
    ViewPrototypes?: { FrameEngine?: unknown };
  };
  const features = engine.capabilities;
  return (
    engine.apiVersion === apiVersion &&
    Array.isArray(features) &&
    requiredCapabilities.every((name) => features.includes(name)) &&
    hasMethods(engine, moduleMethods) &&
    // SDK 58's requireNativeView copies the default view's methods from here.
    // Do not instantiate the view or call a camera command to probe it.
    hasMethods(engine.ViewPrototypes?.FrameEngine, viewMethods)
  );
}

export function cameraClientCompatible(
  hasNitro: () => boolean,
  nativeModule: (name: string) => unknown,
): boolean {
  try {
    return (
      hasNitro() &&
      supportsFrameEngine(nativeModule('FrameEngine')) &&
      ['FrameThumbnail', 'SymbolModule', 'ExpoUI', 'ExpoGlassEffect', 'ExpoMediaLibraryNext'].every(
        (name) => nativeModule(name) != null,
      )
    );
  } catch {
    // A partially updated bridge can throw while resolving native properties.
    return false;
  }
}
