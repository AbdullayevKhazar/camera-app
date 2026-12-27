import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
  createZoomBridge,
  zoomRange,
  displayZoom,
  nativeZoom,
  zoomEnabled,
} from '../src/features/camera/zoom/zoom.ts';

const snapshot = {
  version: 1,
  cameraID: 'rear',
  generation: 3,
  sequence: 1,
  min: 1,
  max: 16,
  multiplier: 0.5,
  factor: 2,
  optical: [],
  ramp: true,
  duringRecording: true,
  origin: 'reset',
  final: true,
};

function connect(zoom) {
  const bridge = createZoomBridge('rear');
  const detach = bridge.attach({ zoom });
  const receive = (patch) => bridge.receive({ nativeEvent: { ...snapshot, ...patch } });
  receive({});
  return { bridge, receive, detach, source: bridge.read() };
}

test('live zoom reports applied factors only and isolates per-sample renders and preset haptics', async () => {
  const sent = [];
  const { bridge, receive, source } = connect(async (...args) => sent.push(args));
  const range = zoomRange(source.capabilities);
  assert.equal(displayZoom(range, source.read()), 1);
  const origins = [];
  source.subscribe((origin) => origins.push(origin));
  let screens = 0;
  bridge.subscribe(() => screens++);
  source.request(nativeZoom(range, 2), 'ramp');
  assert.equal(source.isRamping(), true);
  await Promise.resolve();
  assert.deepEqual(sent, [['rear', 3, 4, 'ramp']]);
  assert.equal(source.read(), 2);
  receive({ sequence: 2, factor: 3, origin: 'preset', final: false });
  assert.equal(source.isRamping(), true);
  receive({ sequence: 3, factor: 4, origin: 'preset' });
  assert.equal(source.isRamping(), false);
  receive({ sequence: 2, factor: 3, origin: 'preset' });
  assert.equal(source.read(), 4);
  assert.equal(screens, 0);
  assert.deepEqual(origins, ['preset', 'preset']);
  receive({ generation: 4, sequence: 4, min: 2, max: 8, factor: 4, duringRecording: false });
  assert.equal(screens, 1);
  assert.equal(zoomEnabled(bridge.read().capabilities, true, false), false);
  assert.notEqual(bridge.read(), source);
});

test('slow native calls bound rapid drag traffic and deliver the clamped trailing value', async () => {
  const sent = [];
  const gate = Promise.withResolvers();
  const { source } = connect((...args) => {
    sent.push(args);
    return gate.promise;
  });
  source.request(-1, 'drag');
  for (let i = 0; i < 1000; i++) source.request(i, 'drag');
  source.request(NaN, 'drag');
  assert.deepEqual(sent, [['rear', 3, 1, 'drag']]);
  gate.resolve();
  await gate.promise;
  assert.deepEqual(sent.at(-1), ['rear', 3, 16, 'drag']);
  assert.equal(sent.length, 2);
});

test('generation changes, camera switching and detach invalidate queued commands and old callbacks', async () => {
  const gate = Promise.withResolvers();
  const sent = [];
  const { bridge, source, receive, detach } = connect((...args) => {
    sent.push(args);
    return gate.promise;
  });
  source.request(3, 'drag');
  source.request(5, 'drag');
  receive({ cameraID: 'front', sequence: 2, factor: 5 });
  assert.equal(source.read(), 2);
  receive({ generation: 4, sequence: 3, factor: 1 });
  receive({ generation: 3, sequence: 4, factor: 8 });
  assert.equal(bridge.read().read(), 1);
  gate.resolve();
  await gate.promise;
  source.request(6, 'preset');
  const current = bridge.read();
  detach();
  current.request(7, 'preset');
  receive({ generation: 5, sequence: 5 });
  assert.equal(bridge.read(), undefined);
  assert.equal(sent.length, 1);
});

test('native pinch cancels pending wheel work, suppresses conflicting commands and restores after final', async () => {
  const gate = Promise.withResolvers();
  const sent = [];
  const { source, receive } = connect((...args) => {
    sent.push(args);
    return gate.promise;
  });
  source.request(3, 'ramp');
  source.request(4, 'drag');
  receive({ sequence: 2, origin: 'preset', factor: 2.3, final: false });
  receive({ sequence: 3, origin: 'pinch', factor: 2.4, final: false });
  assert.equal(source.isRamping(), false);
  source.request(5, 'drag');
  gate.resolve();
  await gate.promise;
  assert.equal(sent.length, 1);
  receive({ sequence: 4, origin: 'pinch', factor: 3.25, final: true });
  assert.equal(source.read(), 3.25);
  source.request(6, 'drag');
  assert.deepEqual(sent.at(-1), ['rear', 3, 6, 'drag']);
});

test('unverified, fixed and interrupted sources fall back, failed commands reconcile without optimistic zoom', async () => {
  const sent = [];
  const { bridge, receive } = connect(async (...args) => {
    sent.push(args);
    throw Error('Unavailable');
  });
  let seq = 2;
  for (const patch of [
    { multiplier: undefined },
    { multiplier: 0 },
    { factor: NaN },
    { max: 1, factor: 1 },
    { factor: undefined },
    { multiplier: Infinity },
  ]) {
    receive({ ...patch, generation: seq + 10, sequence: seq++ });
    assert.equal(bridge.read(), undefined);
  }
  receive({ version: 2, sequence: seq++ });
  assert.equal(bridge.read(), undefined);
  receive({ generation: 32, sequence: seq, ramp: false });
  const source = bridge.read();
  const events = [];
  source.subscribe((origin) => events.push(origin));
  source.request(5, 'ramp');
  await Promise.resolve();
  assert.deepEqual(sent, [['rear', 32, 5, 'preset']]);
  assert.deepEqual(events, ['reset']);
  assert.equal(source.read(), 2);
});

const swift = (name) => readFileSync('modules/frame/ios/' + name + '.swift', 'utf8');
test('source inspection: one native pinch owns scaling and tap requires pinch failure', () => {
  const frame = swift('FrameModule');
  const zoom = swift('Zoom');
  assert.equal((frame.match(/UIPinchGestureRecognizer\(target:/g) ?? []).length, 1);
  assert.match(frame, /tapGesture\.require\(toFail:pinchGesture\)/);
  assert.match(zoom, /gesture\.scale = 1[\s\S]*zoom\.pinch\.offer[\s\S]*zoom\.pinch\.take/);
  assert.match(zoom, /gesture\.state == \.ended[\s\S]*gesture\.state == \.cancelled/);
  assert.match(frame, /func pauseDelivery[\s\S]*invalidateZoom\(\)/);
  assert.match(swift('Session'), /transitionSession\(\.running[\s\S]*startZoom\(device\)/);
  assert.match(
    swift('Manual'),
    /pauseDelivery\(\)[\s\S]*session\.commitConfiguration\(\)[\s\S]*reconcileSession\(\)/,
  );
});

test('source inspection: native commands validate identity, live limits, recording and ramp ownership', () => {
  const zoom = swift('Zoom');
  assert.match(zoom, /if #available\(iOS 18\.0, \*\).*displayVideoZoomFactorMultiplier/);
  assert.match(zoom, /mode == "SDR" && connection\?\.isActive == true/);
  assert.match(zoom, /d\.uniqueID == cameraID[\s\S]*generation == zoom\.generation/);
  assert.match(
    zoom,
    /try d\.lockForConfiguration\(\)\s*defer \{ d\.unlockForConfiguration\(\) \}[\s\S]*live\.target[\s\S]*recording:recording != nil/,
  );
  assert.match(
    zoom,
    /cancelVideoZoomRamp\(\)[\s\S]*d\.ramp\(toVideoZoomFactor:target[\s\S]*d\.videoZoomFactor = target/,
  );
  assert.match(zoom, /observe\(\\\.isRampingVideoZoom\)/);
  assert.doesNotMatch(
    zoom,
    /AVCaptureSession\(|beginConfiguration|activeFormat\s*=|FrameDuration\s*=|startRunning|stopRunning|toggleMovie/,
  );
  const screen = readFileSync('src/features/camera/CameraScreen.tsx', 'utf8');
  assert.match(screen, /onZoom=\{zoomBridge.receive\}/);
  assert.match(screen, /source=\{zoom\}[\s\S]*recording=\{recording\}/);
  assert.doesNotMatch(screen, /ZoomShowcase|simulation/);
});

test('Swift execution: effective limits, recording restrictions, bounded pinch and final scale', (t) => {
  const input = swift('ZoomPolicy') + '\n' + readFileSync('tests/ZoomChecks.swift', 'utf8');
  const result = spawnSync('swift', ['-'], { input, encoding: 'utf8' });
  if (result.error?.code === 'ENOENT') return t.skip('Swift interpreter unavailable');
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});
