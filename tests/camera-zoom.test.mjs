import assert from 'node:assert/strict';
import test from 'node:test';
import { dialUpdates } from '../src/components/controls/dialUpdates.ts';
import {
  zoomRange,
  displayZoom,
  nativeZoom,
  positionOf,
  zoomAt,
  pinchZoom,
  zoomFormatter,
  nearestPreset,
  presetCrossings,
  zoomDrag,
  zoomEnabled,
} from '../src/features/camera/zoom/zoom.ts';

const caps = {
  min: 1,
  max: 20,
  multiplier: 0.5,
  optical: [1, 2, 6],
  ramp: true,
  duringRecording: true,
};
const range = zoomRange(caps);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' ≠ ' + b);

test('zoom converts native factors through the device multiplier and clamps both directions', () => {
  assert.equal(displayZoom(range, 1), 0.5);
  assert.equal(nativeZoom(range, 1), 2);
  assert.equal(nativeZoom(range, -5), 1);
  assert.equal(nativeZoom(range, 200), 20);
  assert.equal(displayZoom(range, 100), 10);
  assert.equal(pinchZoom(range, 1.8, 2), 3.6);
  assert.equal(pinchZoom(range, 1.8, 0.01), 0.5);
  assert.equal(pinchZoom(range, 1.8, 20), 10);
  assert.equal(pinchZoom(range, 1.8, NaN), 1.8);
});

test('logarithmic travel uses a geometric midpoint and round trips across the range', () => {
  close(zoomAt(range, 0.5), Math.sqrt(5));
  for (let i = 0; i <= 100; i++) close(positionOf(range, zoomAt(range, i / 100)), i / 100);
  assert.equal(zoomAt(range, -1), 0.5);
  assert.equal(zoomAt(range, 2), 10);
});

test('optical labels require explicit anchors, independent of digital presets', () => {
  assert.deepEqual(
    range.presets.filter((p) => p.optical).map((p) => p.value),
    [0.5, 1, 3],
  );
  assert.deepEqual(
    range.presets.filter((p) => !p.optical).map((p) => p.value),
    [2, 5],
  );
  assert.equal(nearestPreset(range, 1.8).value, 2);
  const front = zoomRange({ ...caps, multiplier: 1, max: 2.5, optical: [1, 1, 99] });
  assert.deepEqual(front.presets, [
    { value: 1, optical: true },
    { value: 2, optical: false },
  ]);
  assert.equal(nativeZoom(front, 1), 1);
  for (const invalid of [
    { max: 1 },
    { min: 0 },
    { multiplier: undefined },
    { max: Infinity },
    { multiplier: 0 },
  ]) {
    assert.equal(zoomRange({ ...caps, ...invalid }), null);
  }
});

test('numeric readouts localize decimals without padding or trailing zeros', () => {
  const format = zoomFormatter('en-US');
  assert.deepEqual([0.5, 1, 1.2, 1.8, 2, 3.5].map(format), [
    '0.5×',
    '1×',
    '1.2×',
    '1.8×',
    '2×',
    '3.5×',
  ]);
  assert.equal(zoomFormatter('de-DE')(1.2), '1,2×');
});

test('wheel keeps its start value, reverses immediately at limits and flushes the release coordinate', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [];
  const positions = [];
  const drag = zoomDrag(
    range,
    1.8,
    100,
    300,
    dialUpdates(1.8, (value) => {
      sent.push(value);
    }),
    (p) => positions.push(p),
  );
  drag.move(100);
  assert.deepEqual(sent, []);
  drag.move(-300);
  assert.equal(sent[0], 10);
  drag.move(-290);
  assert.ok(positions.at(-1) < 1);
  for (let x = -289; x < -250; x++) drag.move(x);
  drag.finish(-240);
  drag.finish(200);
  t.mock.timers.tick(1000);
  assert.equal(sent.length, 2);
  close(sent.at(-1), zoomAt(range, 0.8));
  close(positions.at(-1), 0.8);
});

test('termination retains the last drag but a replaced camera cancels stale work', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [];
  const slow = Promise.withResolvers();
  const start = () =>
    zoomDrag(
      range,
      1,
      0,
      200,
      dialUpdates(1, (value) => {
        sent.push(value);
        return slow.promise;
      }),
      () => {},
    );
  const drag = start();
  drag.move(10);
  drag.move(20);
  drag.finish();
  assert.equal(sent.length, 2);
  close(sent.at(-1), zoomAt(range, positionOf(range, 1) - 0.1));
  const obsolete = start();
  obsolete.move(10);
  obsolete.move(20);
  obsolete.cancel();
  obsolete.finish();
  slow.resolve();
  await Promise.resolve();
  t.mock.timers.tick(1000);
  assert.equal(sent.length, 3);
});

test('crossings use hysteresis and recording only allows declared zoom support', () => {
  const crossed = presetCrossings(range, 1.8);
  assert.equal(crossed(2.01), true);
  for (const v of [1.99, 2.02, 1.98, 2.05, 2.2]) assert.equal(crossed(v), false);
  assert.equal(crossed(1.99), true);
  assert.equal(zoomEnabled(caps, true, false), true);
  assert.equal(zoomEnabled({ ...caps, duringRecording: false }, true, false), false);
  assert.equal(zoomEnabled(caps, false, true), false);
});
