import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createSaveQueue } from '../src/features/capture/saveQueue.ts';
import { createShutterGate, shutterState } from '../src/components/controls/shutterState.ts';
import { recordingTime } from '../src/features/camera/cameraFormats.ts';
import {
  copy,
  elapsedSeconds,
  hideCameraControls,
  nativeActivity,
  recordingClock,
  recordingReadout,
  recordingWarning,
  sessionStatus,
  suspendedActivity,
} from '../src/features/camera/recordingUI.ts';

test('recording clock aligns to confirmation and skips missed seconds without drifting', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const shown = [];
  let now = 1350;
  const stop = recordingClock(
    1000,
    (v) => shown.push(v),
    () => now,
  );
  now = 2000;
  t.mock.timers.tick(649);
  assert.deepEqual(shown, [0]);
  t.mock.timers.tick(1);
  now = 5120;
  t.mock.timers.tick(1000);
  now = 6000;
  t.mock.timers.tick(880);
  assert.deepEqual(shown, [0, 1, 4, 5]);
  stop();
  now = 10000;
  t.mock.timers.tick(5000);
  assert.deepEqual(shown, [0, 1, 4, 5]);
  assert.equal(recordingTime(elapsedSeconds(123, 3723123)), '01:02:03');
  assert.equal(recordingTime(-0.5), '00:00:00');
  assert.equal(recordingTime(359999.9), '99:59:59');
  assert.equal(recordingTime(360000), '100:00:00');
});

test('only confirmed recording supplies an anchor and exposes Stop across configuration updates', () => {
  const start = { command: 'start', recordingID: 1 };
  const initial = recordingReadout(start, true, false);
  assert.deepEqual(initial, { kind: 'starting' });
  assert.equal(hideCameraControls(initial), false);
  assert.equal(recordingReadout({ command: 'permission' }, true, false), undefined);
  assert.strictEqual(nativeActivity(start, { mode: 'SDR' }, 100), start);
  const live = nativeActivity(start, { recording: true, recordingID: 1 }, 250);
  for (const event of [
    { mode: 'HDR' },
    { recording: true, recordingID: 1 },
    { sessionState: 'running' },
  ]) {
    assert.strictEqual(nativeActivity(live, event, 9999), live);
  }
  assert.deepEqual(recordingReadout(live, true, false), { kind: 'recording', startedAt: 250 });
  for (const command of [undefined, 'stop', 'finish']) {
    const readout = recordingReadout({ ...live, command }, true, false);
    assert.equal(hideCameraControls(readout), true);
    assert.equal(
      readout.kind,
      command === 'stop' ? 'stopping' : command ? 'finishing' : 'recording',
    );
  }
  const stopped = nativeActivity(
    live,
    { recordingID: 1, recording: false, file: 'file.mov' },
    9999,
  );
  assert.equal(recordingReadout(stopped, true, true).kind, 'saving');
  assert.equal(recordingReadout(stopped, true, false), undefined);
  assert.equal(hideCameraControls(), false);
});

test('rapid activations cannot duplicate a recording command and finalization never starts a take', async () => {
  function shutter(activity) {
    return {
      video: true,
      recording: activity.startedAt !== undefined,
      busy: !!activity.command,
      disabled: false,
    };
  }
  const gate = createShutterGate(shutter({}));
  const commands = [];
  const dispatch = () =>
    gate.run(
      () => {
        commands.push('press');
      },
      assert.fail,
      false,
    );
  await Promise.all([dispatch(), dispatch()]);
  gate.update(shutter({ command: 'start' }));
  await dispatch();
  const live = nativeActivity(
    { command: 'start', recordingID: 1 },
    { recording: true, recordingID: 1 },
    0,
  );
  assert.equal(shutterState(shutter(live)).label, 'stop');
  gate.update(shutter(live));
  await Promise.all([dispatch(), dispatch()]);
  for (const command of ['stop', 'finish']) {
    gate.update(shutter({ ...live, command }));
    await dispatch();
  }
  assert.equal(commands.length, 2);
});

test('backgrounding, interrupted files and errors remove the red timer and never resume a take', () => {
  for (const current of [
    { command: 'start' },
    { startedAt: 25 },
    { startedAt: 25, command: 'stop' },
  ]) {
    const pending = suspendedActivity({ ...current, recordingID: 1 });
    assert.equal(recordingReadout(pending, true, false).kind, 'finishing');
    assert.strictEqual(nativeActivity(pending, { recording: true, recordingID: 1 }, 50), pending);
    for (const terminal of [
      { file: 'a.mov', error: 'Recording interrupted' },
      { error: 'Audio unavailable' },
      { file: 'a.mov' },
      { recording: false },
    ]) {
      const ended = nativeActivity(pending, { ...terminal, recording: false, recordingID: 1 }, 80);
      assert.equal(recordingReadout(ended, true, false), undefined);
      assert.strictEqual(nativeActivity(ended, { mode: 'SDR' }, 90), ended);
    }
  }
  assert.equal(
    recordingReadout(suspendedActivity({ command: 'permission' }), true, false),
    undefined,
  );
  assert.equal(recordingWarning('Recording interrupted'), copy.interrupted);
  assert.equal(recordingWarning('Microphone unavailable'), copy.microphone);
  assert.equal(recordingWarning('There is not enough available disk space.'), copy.storage);
  assert.equal(recordingWarning('No audio was recorded.'), 'No audio was recorded.');
});

test('terminal failure offers retry even after a successful startup, and resume needs no new caps', () => {
  let session = sessionStatus('running');
  assert.equal(session.ready, true);
  for (const state of [
    'interrupted',
    'recovering',
    'configuring',
    'starting',
    'stopping',
    'idle',
  ]) {
    session = sessionStatus(state);
    assert.deepEqual(session, { ready: false, failure: '' });
  }
  session = sessionStatus('failed', 'Camera unavailable');
  assert.equal(session.ready, false);
  assert.ok(session.failure);
  assert.deepEqual(sessionStatus('running'), { ready: true, failure: '' });
});

test('unrelated errors, stale events and delayed confirmations never change the active take', () => {
  const live = { recordingID: 2, startedAt: 999 };
  for (const event of [
    { error: 'busy' },
    { file: 'old.jpg' },
    { recordingID: 1, recording: false },
    { recordingID: 1, finishing: true },
  ]) {
    assert.strictEqual(nativeActivity(live, event, 1000), live);
  }
  const finishing = nativeActivity(live, { recordingID: 2, finishing: true }, 1001);
  assert.deepEqual(finishing, { recordingID: 2, command: 'finish' });
  const ended = nativeActivity(
    finishing,
    { recordingID: 2, recording: false, error: 'No frames' },
    1002,
  );
  assert.deepEqual(ended, {});
  assert.strictEqual(nativeActivity(ended, { recordingID: 2, recording: true }, 1003), ended);
});

test('command rejection releases an unstarted take without resetting a valid duplicate or automatic stop', () => {
  const start = { recordingID: 7, command: 'start' };
  const rejected = { recordingID: 7, rejected: 'start', activeTake: false };
  assert.deepEqual(nativeActivity(start, rejected, 1), {});
  assert.deepEqual(nativeActivity(suspendedActivity(start), rejected, 1), {});
  const live = { recordingID: 7, startedAt: 0 };
  assert.strictEqual(nativeActivity(live, { ...rejected, activeTake: true }, 1), live);
  const automatic = { recordingID: 7, rejected: 'stop', activeTake: true, finishing: true };
  assert.deepEqual(nativeActivity({ ...live, command: 'stop' }, automatic, 2), {
    recordingID: 7,
    command: 'finish',
  });
});

test('gallery success waits for the pair, overlapping saves queue and retry only transfers unsaved files', async () => {
  const writes = [];
  let allowed = false;
  const queue = createSaveQueue(
    {
      async saveMedia(uri) {
        writes.push(uri);
        if (writes.length === 2) throw Error('disk full');
        if (uri === 'next.jpg') return 'cache.jpg';
      },
    },
    async () => allowed,
  );
  await Promise.all([
    queue.save('graded.mov', 'original.mov'),
    queue.save('next.jpg'),
    queue.save('graded.mov', 'original.mov'),
  ]);
  const denied = queue.read().pending;
  assert.equal(denied.reason, 'permission');
  assert.deepEqual(writes, []);
  allowed = true;
  await Promise.all([queue.retry(denied), queue.retry(denied)]);
  const partial = queue.read();
  assert.equal(partial.pending.reason, 'save');
  assert.equal(partial.lastSaved, undefined);
  await queue.discard(denied);
  await queue.retry(partial.pending);
  await queue.save('graded.mov', 'original.mov');
  assert.deepEqual(writes, ['graded.mov', 'original.mov', 'original.mov', 'next.jpg']);
  assert.deepEqual(queue.read(), { busy: false, lastSaved: 'next.jpg', thumbnail: 'cache.jpg' });
});

test('restart recovers the surviving sibling, and discard cannot delete a committed or later file', async () => {
  const files = new Set(['a.jpg', 'original.jpg', 'b.mov']);
  const removed = [];
  const inbox = {
    async pendingMedia() {
      return [...files].map((file) => ({ file }));
    },
    async saveMedia(uri) {
      if (uri === 'original.jpg') throw Error('full');
      assert.ok(files.delete(uri));
    },
    async discardMedia(uri) {
      removed.push(uri);
      files.delete(uri);
    },
  };
  const first = createSaveQueue(inbox, async () => true);
  await first.save('a.jpg', 'original.jpg');
  assert.deepEqual([...files], ['original.jpg', 'b.mov']);
  const second = createSaveQueue(inbox, async () => true);
  await Promise.all([second.restore(), second.restore()]);
  const pending = second.read().pending;
  assert.equal(pending.primary, 'original.jpg');
  await Promise.all([second.discard(pending), second.discard(pending)]);
  assert.deepEqual(removed, ['original.jpg']);
  assert.equal(second.read().lastSaved, 'b.mov');
  assert.equal(files.size, 0);
});

test('failed inbox scan is retryable and concurrent restored and delivered files import once', async () => {
  const writes = [];
  let attempts = 0;
  const queue = createSaveQueue(
    {
      async pendingMedia() {
        if (++attempts === 1) throw Error('locked');
        return [{ file: 'photo.jpg', original: 'original.jpg' }];
      },
      async saveMedia(uri) {
        writes.push(uri);
      },
    },
    async () => true,
  );
  await queue.restore();
  const failed = queue.read().pending;
  assert.equal(failed.reason, 'scan');
  await queue.discard(failed);
  await Promise.all([queue.retry(failed), queue.save('photo.jpg', 'original.jpg')]);
  assert.deepEqual(writes, ['photo.jpg', 'original.jpg']);
  assert.equal(queue.read().lastSaved, 'photo.jpg');
});

test('preview and shutter keep fixed layout slots while hidden controls release touches', () => {
  const layout = readFileSync('src/features/camera/CameraLayout.tsx', 'utf8');
  const screen = readFileSync('src/features/camera/CameraScreen.tsx', 'utf8');
  assert.equal((layout.match(/\{preview\}/g) ?? []).length, 1);
  assert.equal((layout.match(/\{shutter\}/g) ?? []).length, 1);
  assert.match(screen, /<CameraPreview\s+key=\{revision\}/);
  assert.match(layout, /const touches = chrome.hidden \? 'none' : 'box-none'/);
  assert.equal((layout.match(/pointerEvents=\{touches\}/g) ?? []).length, 3);
  assert.match(layout, /pointerEvents=\{recordingZoom \? 'box-none' : touches\}/);
  assert.match(layout, /!recordingZoom && looks[\s\S]+!recordingZoom && compare/);
  assert.match(layout, /\{gallery\}\s*<\/Animated.View>\s*\{shutter\}\s*<Animated.View/);
});
