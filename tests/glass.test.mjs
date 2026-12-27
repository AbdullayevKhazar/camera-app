import assert from 'node:assert/strict';
import test from 'node:test';
import { glassMaterial, supportsLiquidGlass } from '../src/components/glass/glassCapabilities.ts';

const supported = {
  isGlassEffectAPIAvailable: () => true,
  isLiquidGlassAvailable: () => true,
};

test('only eligible iOS versions query native glass support', () => {
  let calls = 0;
  const check = () => {
    calls += 1;
    return true;
  };
  const api = { isGlassEffectAPIAvailable: check, isLiquidGlassAvailable: check };
  for (const [os, version] of [
    ['ios', '16.4'],
    ['ios', '18.7'],
    ['ios', 'unknown'],
    ['android', 35],
    ['web', '26'],
  ]) {
    assert.equal(supportsLiquidGlass(os, version, api), false);
  }
  assert.equal(calls, 0);
  assert.equal(supportsLiquidGlass('ios', '26.0.1', api), true);
  assert.equal(supportsLiquidGlass('ios', 27, api), true);
  assert.equal(calls, 4);
});

test('the design and runtime API must both be available, including on a new OS', () => {
  for (const key of Object.keys(supported)) {
    assert.equal(supportsLiquidGlass('ios', '26', { ...supported, [key]: () => false }), false);
    assert.equal(
      supportsLiquidGlass('ios', '26', {
        ...supported,
        [key]: () => {
          throw new Error('missing native module');
        },
      }),
      false,
    );
  }
});

test('accessibility preferences override glass and transparency takes precedence', () => {
  for (const available of [false, true]) {
    assert.equal(glassMaterial(available, true, true), 'opaque');
    assert.equal(glassMaterial(available, true, false), 'opaque');
    assert.equal(glassMaterial(available, false, true), 'translucent');
  }
  assert.equal(glassMaterial(false, false, false), 'translucent');
  assert.equal(glassMaterial(true, false, false), 'glass');
});
