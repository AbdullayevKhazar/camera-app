import assert from 'node:assert/strict';
import test from 'node:test';
import { createCameraValues } from '../src/features/camera/cameraValues.ts';
import { dialUpdates } from '../src/components/controls/dialUpdates.ts';
import {
  autoHide,
  contains,
  viewfinder,
  focusLayout,
  exposureDrag,
  exposureEnabled,
  exposureFormatter,
  evPosition,
  focusGesture,
  focusLabels,
  fullyLocked,
} from '../src/features/camera/focus/focus.ts';

const wide = { width: 1920, height: 1080 };
const standard = { width: 1440, height: 1080 };
const portrait = { width: 360, height: 720 };
const full = { x: 0, y: 0, ...portrait };
const tap = { x: 100, y: 320 };
const range = [-2, 3, 0.5];

test('focus accessibility labels follow the locale and center lock requires a handler', () => {
  assert.equal(focusLabels('az-AZ').exposure, 'Ekspozisiya kompensasiyası');
  assert.equal(focusLabels('en-US').exposure, 'Exposure compensation');
  const requests = [];
  const gesture = focusGesture(
    full,
    () => assert.fail('Unexpected tap'),
    (p) => requests.push(p),
  );
  gesture.begin(tap, 1);
  gesture.lockCenter();
  gesture.end(tap, 0);
  assert.deepEqual(requests, [{ x: 180, y: 360 }]);
});

test('focus hit testing matches aspect fit in both orientations and rejects bars', () => {
  const frame = viewfinder(portrait, [wide], false);
  assert.deepEqual(frame, { x: 0, y: 40, width: 360, height: 640 });
  assert.equal(contains(frame, { x: 14, y: 39 }), false);
  assert.equal(contains(frame, { x: 14, y: 40 }), true);
  assert.equal(contains(frame, { x: 14, y: 680 }), false);
  assert.deepEqual(viewfinder({ width: 720, height: 360 }, [standard], true), {
    x: 120,
    y: 0,
    width: 480,
    height: 360,
  });
  const safe = viewfinder(portrait, [wide, standard], false);
  assert.deepEqual(safe, { x: 0, y: 120, width: 360, height: 480 });
  assert.equal(viewfinder(portrait, [], false), null);
  assert.equal(viewfinder(portrait, [{ width: 0, height: 800 }], false), null);
  const observed = [];
  const gesture = focusGesture(frame, (p) => observed.push(p));
  gesture.begin(tap, 1);
  gesture.end(tap, 0);
  assert.deepEqual(observed, [tap]); // no second rotation or mirroring
});

test('focus frame and EV touch region stay inside edge and toolbar bounds', () => {
  for (const bounds of [portrait, { width: 640, height: 280 }, { width: 320, height: 404 }]) {
    for (const x of [1, bounds.width / 2, bounds.width - 1]) {
      for (const y of [1, bounds.height / 2, bounds.height - 1]) {
        const layout = focusLayout({ x, y }, bounds, 52, 90, 44);
        assert.ok(layout.left >= 0 && layout.left + 72 <= bounds.width);
        assert.ok(layout.top >= 0 && layout.top + 72 <= bounds.height);
        const slider = layout.slider;
        assert.ok(slider.left >= 0 && slider.left + 44 <= bounds.width);
        assert.ok(slider.top >= 52 && slider.top + slider.height <= bounds.height - 90);
        assert.ok(slider.height >= 88 && slider.height <= 184);
        if (x === 1) assert.ok(slider.left >= layout.left + 72);
        if (x === bounds.width - 1) assert.ok(slider.left + 44 <= layout.left);
      }
    }
  }
  assert.equal(focusLayout(tap, { width: 240, height: 140 }, 52, 90, 44).slider, null);
});

test('exposure eligibility respects access, limits, recording and restored manual exposure', () => {
  assert.equal(exposureEnabled(range, true, false, false), true);
  for (const bad of [undefined, [0, 0, 0], [-2, 2, 3], [-2, Infinity, 1], [-2, 3, NaN]])
    assert.equal(exposureEnabled(bad, true, false, false), false);
  assert.equal(exposureEnabled(range, true, false, true), false);
  assert.equal(exposureEnabled(range, false, false, false), false);
  const values = createCameraValues();
  for (const key of ['ISO', 'Shutter ms']) {
    values.setManual(key, 50);
    values.resetManual();
    assert.equal(exposureEnabled(range, true, values.customExposure(), false), false);
    values.clearCustomExposure();
    assert.equal(values.customExposure(), false);
  }
  values.setManual('Focus', 0.25);
  assert.equal(values.customExposure(), false);
});

test('EV drag starts at reported bias, clamps, reverses and flushes the final coordinate once', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [],
    positions = [];
  const drag = exposureDrag(
    range,
    0.5,
    200,
    100,
    dialUpdates(0.5, (v) => {
      sent.push(v);
    }),
    (pos) => positions.push(pos),
  );
  assert.equal(evPosition(range, 0.5, 100), 50);
  drag.move(200);
  assert.deepEqual(sent, []);
  drag.move(0);
  drag.move(10);
  assert.deepEqual(positions, [0, 10]);
  drag.move(400);
  assert.equal(positions.at(-1), 100);
  drag.finish(380);
  drag.finish(300);
  t.mock.timers.tick(1000);
  assert.deepEqual(sent, [3, -1]);
  assert.equal(positions.at(-1), 80);
});

test('EV termination retains last value, interruption cancels unsent work on a slow session', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const gate = Promise.withResolvers();
  const sent = [];
  const start = () =>
    exposureDrag(
      range,
      0.5,
      100,
      100,
      dialUpdates(0.5, (v) => {
        sent.push(v);
        return gate.promise;
      }),
      () => {},
    );
  const first = start();
  first.move(90);
  first.move(80);
  first.finish();
  assert.deepEqual(sent, [1, 1.5]);
  const stale = start();
  stale.move(110);
  stale.move(120);
  stale.cancel();
  stale.finish(10);
  gate.resolve();
  await Promise.resolve();
  t.mock.timers.tick(1000);
  assert.deepEqual(sent, [1, 1.5, 0]);
});

test('EV readout is signed and localized without negative zero', () => {
  const format = exposureFormatter('en-US');
  assert.deepEqual([0.3, 1, -0.67, -0.01, 0].map(format), [
    '+0.3 EV',
    '+1.0 EV',
    '-0.7 EV',
    '0.0 EV',
    '0.0 EV',
  ]);
  assert.equal(exposureFormatter('de-DE')(1.25), '+1,3 EV');
});

test('focus gestures reject movement, multi-touch, invalid starts, cancellations and stale holds', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const calls = [];
  const g = focusGesture(
    full,
    () => calls.push('tap'),
    () => calls.push('lock'),
  );
  for (const cancel of [
    () => g.move({ ...tap, x: 150 }, 1),
    () => g.move(tap, 2),
    () => g.begin(tap, 2),
    () => g.begin({ ...tap, y: -1 }, 1),
    () => g.cancel(),
  ]) {
    g.begin(tap, 1);
    cancel();
    g.end(tap, 0);
  }
  g.begin(tap, 1);
  t.mock.timers.tick(499);
  g.cancel();
  t.mock.timers.tick(500);
  assert.deepEqual(calls, []);
  g.begin(tap, 1);
  t.mock.timers.tick(500);
  g.end(tap, 0);
  assert.deepEqual(calls, ['lock']);
  assert.equal(fullyLocked(), false);
  for (const focus of [true, false])
    for (const exposure of [true, false]) {
      assert.equal(fullyLocked({ focus, exposure }), focus && exposure);
    }
  const unsupported = focusGesture(full, () => calls.push('tap'));
  assert.equal(unsupported.lockCenter, undefined);
  unsupported.begin(tap, 1);
  t.mock.timers.tick(501);
  unsupported.end(tap, 0);
  assert.deepEqual(calls, ['lock']);
});

test('focus auto-hide restarts after activity and stays suspended for adjustment or lock', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let count = 0;
  const hide = () => count++;
  const cancel = autoHide(false, false, hide);
  t.mock.timers.tick(2499);
  cancel();
  autoHide(true, false, hide);
  autoHide(false, true, hide);
  t.mock.timers.tick(5000);
  assert.equal(count, 0);
  autoHide(false, false, hide);
  t.mock.timers.tick(2500);
  assert.equal(count, 1);
});
