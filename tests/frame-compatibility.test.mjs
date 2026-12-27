import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import {
  cameraClientCompatible,
  supportsFrameEngine,
} from '../src/features/camera/frameCompatibility.ts';

const read = (path) => readFileSync(path, 'utf8');
const swift = read('modules/frame/ios/FrameModule.swift');
const [moduleSource, viewSource] = swift.split('View(FrameView.self)');
const methods = (source) =>
  Object.fromEntries(
    [...source.matchAll(/AsyncFunction\("(\w+)"\)/g)].map(([, key]) => [key, assert.fail]),
  );

// Build the fixture from registered Swift exports. None of the functions
// should be invoked during startup, including the entitlement check.
function installed() {
  const features = moduleSource.match(/Constant\("capabilities"\)\s*\{([^}]+)\}/)[1];
  return {
    apiVersion: Number(moduleSource.match(/Constant\("apiVersion"\)\s*\{\s*(\d+)/)[1]),
    capabilities: [...features.matchAll(/"(\w+)"/g)].map(([, key]) => key),
    ...methods(moduleSource),
    ViewPrototypes: { FrameEngine: methods(viewSource) },
  };
}

test('registered Swift API satisfies the camera contract, with optional future capabilities allowed', () => {
  const engine = installed();
  assert.equal(supportsFrameEngine(engine), true);
  engine.capabilities.push('additional');
  assert.equal(supportsFrameEngine(engine), true);
  assert.equal(
    cameraClientCompatible(
      () => true,
      (name) => (name === 'FrameEngine' ? engine : {}),
    ),
    true,
  );
});

test('reject obsolete versions, incomplete claims and missing module or view functions', () => {
  const engine = installed();
  for (const apiVersion of [undefined, 0, 1, 2, 4, '3', null]) {
    assert.equal(supportsFrameEngine({ ...engine, apiVersion }), false);
  }
  for (const capabilities of [
    null,
    {},
    'sessionState',
    [],
    ...engine.capabilities.map((name) => engine.capabilities.filter((key) => key !== name)),
  ])
    assert.equal(supportsFrameEngine({ ...engine, capabilities }), false);
  assert.equal(supportsFrameEngine({ ...engine, ViewPrototypes: undefined }), false);
  for (const key of ['internalAccess', 'pendingMedia', 'saveMedia', 'discardMedia'])
    assert.equal(supportsFrameEngine({ ...engine, [key]: null }), false);
  for (const key of [
    'look',
    'zoom',
    'adjust',
    'focusLock',
    'mode',
    'startRecording',
    'stopRecording',
    'snap',
  ]) {
    const partial = installed();
    delete partial.ViewPrototypes.FrameEngine[key];
    assert.equal(supportsFrameEngine(partial), false);
  }
});

test('missing modules and throwing bridge properties fail closed', () => {
  assert.equal(
    cameraClientCompatible(() => false, assert.fail),
    false,
  );
  assert.equal(
    cameraClientCompatible(
      () => true,
      () => {
        throw Error('bridge missing');
      },
    ),
    false,
  );
  assert.equal(
    cameraClientCompatible(
      () => true,
      () => ({
        get capabilities() {
          throw Error('old module');
        },
      }),
    ),
    false,
  );
  for (const missing of [
    'FrameEngine',
    'FrameThumbnail',
    'SymbolModule',
    'ExpoUI',
    'ExpoGlassEffect',
    'ExpoMediaLibraryNext',
  ]) {
    assert.equal(
      cameraClientCompatible(
        () => true,
        (name) => (name === missing ? null : name === 'FrameEngine' ? installed() : {}),
      ),
      false,
    );
  }
});

test('production App selects the rebuild screen before a legacy client can import the camera', () => {
  const source = ts.transpileModule(read('App.tsx'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const element = (type, props) => ({ type, props });
  for (const engine of [null, { internalAccess: assert.fail }, installed()]) {
    const imports = {
      expo: {
        isRunningInExpoGo: () => false,
        requireOptionalNativeModule: (name) => (name === 'FrameEngine' ? engine : {}),
      },
      react: { lazy: () => 'camera', Suspense: 'suspense' },
      'react/jsx-runtime': { jsx: element, jsxs: element },
      'react-native': { Platform: { OS: 'ios' }, TurboModuleRegistry: { get: () => ({}) } },
      'react-native-safe-area-context': {},
      '@/components/ui/Screen': {},
      '@/features/entry/EntryScreen': { EntryScreen: 'entry' },
      '@/features/camera/frameCompatibility': { cameraClientCompatible },
    };
    const api = {};
    new Function('exports', 'require', '__DEV__', source)(
      api,
      (key) => {
        assert.ok(key in imports, 'Unexpected eager import: ' + key);
        return imports[key];
      },
      false,
    );
    const selected = api.default().props.children[1];
    if (engine?.apiVersion) assert.equal(selected.props.children.type, 'camera');
    else {
      assert.equal(selected.type, 'entry');
      assert.match(selected.props.message, /rebuild required/i);
    }
  }
});
