import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createFocusBridge, nativeFrame } from '../src/features/camera/focus/nativeFocus.ts';
import { createCameraValues } from '../src/features/camera/cameraValues.ts';

const swift = (name) => readFileSync('modules/frame/ios/' + name + '.swift', 'utf8');
const frame = { x: 0, y: 80, width: 320, height: 480 };
const bounds = { width: 320, height: 640 };
const snapshot = {
  cameraID: 'front',
  generation: 'A',
  serial: 1,
  epoch: 'preview1',
  point: { x: 100, y: 140 },
  frame,
  bounds,
  recording: false,
};

test('only accepted positions in the active preview drive the native reticle', () => {
  const bridge = createFocusBridge('front');
  let events = 0;
  const unsubscribe = bridge.subscribe(() => events++);
  bridge.receive(snapshot);
  assert.equal(bridge.read(), undefined);
  bridge.reset('front', 'A');
  bridge.receive(snapshot);
  assert.deepEqual(nativeFrame(bridge.read(), bounds, false), frame);
  assert.equal(nativeFrame(bridge.read(), { width: 640, height: 320 }, false), undefined);
  assert.equal(nativeFrame(bridge.read(), bounds, true), undefined);
  assert.equal(nativeFrame({ ...snapshot, frame: { ...frame, y: 200 } }, bounds, false), undefined);
  bridge.receive({
    ...snapshot,
    frame: { ...frame },
    point: { ...snapshot.point },
    focus: true,
    exposure: false,
  });
  assert.equal(bridge.read().frame, frame);
  assert.equal(bridge.read().point, snapshot.point);
  bridge.receive({ ...snapshot, serial: 0 });
  bridge.receive({ ...snapshot, cameraID: 'rear' });
  assert.equal(events, 2);
  assert.equal(bridge.read().focus, true);
  bridge.reset('front', 'B');
  bridge.receive(snapshot);
  assert.equal(bridge.read(), undefined);
  unsubscribe();
  bridge.receive({ ...snapshot, generation: 'B' });
  assert.equal(events, 3);
});

test('readback reconciles clamped values and paired exposure without accepting late controls', () => {
  const bridge = createFocusBridge('front');
  const values = createCameraValues();
  let updates = 0;
  values.subscribe(() => updates++);
  const apply = (event) => {
    if (bridge.accepts(event)) values.reconcile(event.applied, event.custom);
  };
  const applied = { EV: 1.75, ISO: 120, 'Shutter ms': 16.66, Focus: 0.93, Kelvin: 4850 };
  bridge.reset('front', 'A');
  apply({ ...snapshot, applied, custom: true });
  assert.equal(updates, 1);
  for (const [key, value] of Object.entries(applied)) assert.equal(values.manual(key), value);
  assert.equal(values.customExposure(), true);
  apply({ ...snapshot, applied: { EV: NaN, Focus: 0.93 }, custom: true });
  assert.equal(updates, 1);
  bridge.reset();
  apply({ ...snapshot, applied: { EV: 3 }, custom: false });
  bridge.reset('front', 'B');
  apply({ ...snapshot, applied: { ISO: 500 }, custom: false });
  assert.equal(values.manual('EV'), 1.75);
  assert.equal(values.manual('ISO'), 120);
  assert.equal(values.customExposure(), true);
  apply({ ...snapshot, generation: 'B', applied: { EV: 0 }, custom: false });
  assert.equal(values.customExposure(), false);
  assert.equal(values.manual('Kelvin'), 4850);
  assert.equal(updates, 2);
});

test('Swift focus eligibility and sensor mapping cover mirrored rotations and letterboxing', (t) => {
  const result = spawnSync('swift', ['-'], {
    input: swift('FocusPolicy') + '\n' + readFileSync('tests/FocusChecks.swift', 'utf8'),
    encoding: 'utf8',
  });
  if (result.error?.code === 'ENOENT') return t.skip('Swift interpreter unavailable');
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});

test('source inspection: one native gesture path, selective lock and no writer or zoom changes', () => {
  const view = swift('FrameModule'),
    focus = swift('Focus');
  assert.match(view, /hold.minimumPressDuration = 0\.5/);
  assert.match(
    view,
    /tapGesture.require\(toFail:hold\)[\s\S]+tapGesture.require\(toFail:pinchGesture\)/,
  );
  assert.match(view, /self.previewEpoch == epoch[\s\S]+self.focusAction/);
  assert.match(focus, /mode == "SDR".*!zoom.pinching/);
  assert.match(focus, /AVMakeRect\(aspectRatio:imageSize/);
  assert.match(focus, /mirrored:connection.isVideoMirrored/);
  assert.match(focus, /d\.exposurePointOfInterest = sensor/);
  assert.match(focus, /state.priorFocus != nil && d.focusMode == .locked && !d.isAdjustingFocus/);
  assert.match(
    focus,
    /state.priorExposure != nil && d.exposureMode == .locked && !d.isAdjustingExposure/,
  );
  assert.doesNotMatch(
    focus,
    /manualValues\.remove|setExposureModeCustom|setWhiteBalanceModeLocked|videoZoomFactor|FrameDuration|beginConfiguration|stopMovie/,
  );
  assert.match(view, /invalidateFocus\(\)\s*cancelControls\(\)\s*invalidateZoom\(\)/);
});

test('source inspection: device completions return to session queue and superseded adjustments cannot publish', () => {
  const manual = swift('Manual');
  for (const method of [
    'setExposureModeCustom',
    'setFocusModeLocked',
    'setExposureTargetBias',
    'setWhiteBalanceModeLocked',
  ])
    assert.match(manual, new RegExp(method + '\\(.*completionHandler:completion\\)'));
  assert.match(manual, /self.queue.async \{\s*self.settleControl/);
  assert.match(manual, /guard pendingControls\[channel\(key\)\] === request/);
  assert.match(manual, /token == generation, device === d, canCapture/);
  assert.match(manual, /temperatureAndTintValues\(for:gains\)/);
  assert.doesNotMatch(manual, /completionHandler:nil|\.sync\(|\.wait\(/);
  assert.doesNotMatch(
    readFileSync('src/features/camera/CameraTools.tsx', 'utf8'),
    /values.setManual/,
  );
});
