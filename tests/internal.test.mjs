import assert from 'node:assert/strict';
import process from 'node:process';
import ts from 'typescript';
import { access, productLabel, proEntitlement } from '../src/features/purchases/access.ts';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const read = (path) => readFileSync(path, 'utf8');
const profiles = JSON.parse(read('eas.json')).build;
const internal = 'testflight-internal';

test('the real Pro hook requires native approval or RevenueCat access', async () => {
  const js = ts.transpileModule(read('src/features/purchases/usePro.tsx'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  for (const [approval, paid, expected] of [
    [true, false, true],
    [false, false, false],
    [false, true, true],
    ['1', false, false],
    [null, false, false],
  ]) {
    let index = 0;
    const effects = [];
    const values = [];
    const react = {
      useEffect: (fn) => effects.push(fn),
      useState: (initial) => {
        const key = index++;
        if (!(key in values)) values[key] = typeof initial === 'function' ? initial() : initial;
        return [
          values[key],
          (v) => {
            values[key] = v;
          },
        ];
      },
      useRef: (current) => ({ current }),
      useCallback: (fn) => fn,
    };
    const modules = {
      react,
      'react-native': { AppState: { addEventListener: () => ({ remove() {} }) } },
      expo: {
        requireNativeModule: () => ({
          internalAccess: async () => {
            if (approval === null) throw Error();
            return approval;
          },
        }),
      },
      './access': {
        proEntitlement,
        access: (...args) =>
          paid
            ? access('', '', Date.now(), { isActive: true, expirationDate: null })
            : access(...args),
      },
    };
    const api = {};
    new Function('exports', 'require', 'process', '__DEV__', js)(
      api,
      (k) => modules[k] ?? {},
      { env: { EXPO_PUBLIC_REVENUECAT_TEST_KEY: 'test_debug_only' } },
      false,
    );
    assert.equal(api.usePro().pro, paid);
    const cleanup = effects[0]();
    await Promise.resolve();
    index = 0;
    const reconciled = api.usePro();
    assert.equal(reconciled.pro, expected);
    assert.equal(reconciled.proUntil, expected ? Number.MAX_SAFE_INTEGER : 0);
    cleanup();
  }
});
test('Qevrion and legacy products preserve the longest valid entitlement', () => {
  const lifetime = { isActive: true, expirationDate: null };
  const monthly = { isActive: true, expirationDate: '2027-01-01T00:00:00Z' };
  const yearly = { isActive: true, expirationDate: '2027-12-01T00:00:00Z' };
  assert.equal(proEntitlement({ qevrion_pro: monthly }), monthly);
  assert.equal(proEntitlement({ pro: lifetime, qevrion_pro: monthly }), lifetime);
  assert.equal(proEntitlement({ pro: monthly, qevrion_pro: yearly }), yearly);
  assert.equal(
    proEntitlement({ pro: yearly, qevrion_pro: { ...lifetime, isActive: false } }),
    yearly,
  );
  assert.equal(
    proEntitlement({ qevrion_pro: { ...monthly, expirationDate: 'invalid' } }),
    undefined,
  );
  for (const id of [
    'lifetime',
    'yearly',
    'monthly',
    'camera_pro_lifetime',
    'camera_pro_annual',
    'camera_pro_monthly',
  ])
    assert.ok(productLabel(id));
  assert.equal(productLabel('unrelated'), undefined);
});

function passes(profile, flag, platform = 'ios') {
  const env = { ...process.env, EAS_BUILD_PROFILE: profile, EAS_BUILD_PLATFORM: platform };
  delete env.FRAME_INTERNAL_PRO;
  if (flag !== undefined) env.FRAME_INTERNAL_PRO = flag;
  const check = spawnSync(process.execPath, ['scripts/check-profile.mjs'], { env });
  if (check.error) throw check.error;
  return check.status === 0;
}
test('only the internal store profile opts into the testing build', () => {
  const target = profiles[internal];
  assert.equal(target.extends, 'production');
  assert.equal(target.distribution, 'store');
  assert.equal(target.environment, 'preview');
  assert.equal(profiles.production.environment, 'production');
  assert.equal(
    JSON.parse(read('package.json')).scripts['eas-build-pre-install'],
    'node scripts/check-profile.mjs',
  );
  for (const [key, profile] of Object.entries(profiles)) {
    const flag = profile.env?.FRAME_INTERNAL_PRO;
    assert.equal(flag, key === internal ? '1' : undefined);
    assert.ok(passes(key, flag));
  }
});
test('override fails closed on production, other profiles and incorrect platforms', () => {
  for (const profile of ['production', 'development', 'preview', ''])
    assert.equal(passes(profile, '1'), false);
  for (const flag of [undefined, '0', 'true']) assert.equal(passes(internal, flag), false);
  assert.equal(passes(internal, '1', 'android'), false);
});
test('native override requires an internal binary and a verified sandbox application', () => {
  const id = 'com.xezerabdullayev.framecamera';
  assert.equal(JSON.parse(read('app.json')).expo.ios.bundleIdentifier, id);
  const pod = read('modules/frame/ios/FrameEngineKit.podspec');
  assert.match(pod, /ENV\['EAS_BUILD_PROFILE'\] == 'testflight-internal'/);
  assert.match(pod, /if internal[\s\S]*SWIFT_ACTIVE_COMPILATION_CONDITIONS[\s\S]*elsif ENV.key/);
  const source = read('modules/frame/ios/FrameModule.swift');
  const gate = source
    .split('private static func internalAccess()')[1]
    .split('public func definition')[0];
  assert.ok(gate.includes('transaction.bundleID == "' + id + '"'));
  assert.match(
    gate,
    /#if FRAME_INTERNAL_PRO[\s\S]*case \.verified[\s\S]*environment == \.sandbox[\s\S]*#endif\s+return false/,
  );
});
