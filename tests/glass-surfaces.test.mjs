import assert from 'node:assert/strict';
import test from 'node:test';
import {
  panelHeight,
  resolveSurface,
  segmentChange,
} from '../src/components/glass/surfacePolicy.ts';

test('nested controls draw no extra material, even under Reduce Transparency', () => {
  for (const allowed of ['glass', 'translucent', 'opaque']) {
    for (const requested of [undefined, 'glass', 'opaque', 'translucent']) {
      assert.equal(resolveSurface(true, allowed, requested), 'plain');
    }
  }
});

test('surface overrides can request a safer fallback but cannot bypass accessibility', () => {
  assert.equal(resolveSurface(false, 'glass'), 'glass');
  assert.equal(resolveSurface(false, 'glass', 'translucent'), 'translucent');
  assert.equal(resolveSurface(false, 'glass', 'opaque'), 'opaque');
  assert.equal(resolveSurface(false, 'translucent', 'glass'), 'translucent');
  assert.equal(resolveSurface(false, 'opaque', 'translucent'), 'opaque');
  assert.equal(resolveSurface(false, 'opaque', 'glass'), 'opaque');
});

test('disabled, stale and repeated segment presses cannot change selection', () => {
  const options = [{ value: '24' }, { value: '30' }, { value: '60', disabled: true }];
  const proposals = ['60', '24', '120', '30'].map((next) => segmentChange(options, '24', next));
  assert.deepEqual(proposals, [undefined, undefined, undefined, '30']);
  assert.equal(segmentChange(options, '24', '30'), '30');
  assert.equal(segmentChange(options, '30', '30'), undefined);
});

test('floating panel respects both safe edges after rotation and smaller explicit limits', () => {
  assert.equal(panelHeight(852, 59, 34, 12), 735);
  assert.equal(panelHeight(393, 0, 21, 12, 450), 348);
  assert.equal(panelHeight(393, 0, 21, 12, 160), 160);
  assert.equal(panelHeight(20, 0, 21, 12), 0);
  assert.equal(panelHeight(852, 59, 34, 12, 0), 0);
});
