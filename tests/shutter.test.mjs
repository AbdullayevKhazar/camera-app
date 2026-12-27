import assert from 'node:assert/strict';
import test from 'node:test';
import { createShutterGate, shutterState } from '../src/components/controls/shutterState.ts';

const photo = { video: false, recording: false, busy: false, disabled: false };
const video = { ...photo, video: true };
const recording = { ...video, recording: true };
const starting = { ...video, busy: true };
const stopping = { ...recording, busy: true };

test('shutter stays round during start and square during stop until engine confirmation', () => {
  const inputs = [photo, video, starting, video, starting, recording, stopping, video, photo];
  const states = inputs.map(shutterState);
  assert.deepEqual(
    states.map((state) => state.square),
    [false, false, false, false, false, true, true, false, false],
  );
  assert.deepEqual(
    states.map((state) => state.red),
    [false, true, true, true, true, true, true, true, false],
  );
  assert.deepEqual(
    states.map((state) => state.label),
    ['photo', 'start', 'processing', 'start', 'processing', 'stop', 'processing', 'start', 'photo'],
  );
  assert.equal(shutterState({ ...recording, video: false }).action, 'stop');
});

test('a touch invokes one photo command immediately, then feedback, without a duplicate', async () => {
  const gate = createShutterGate(photo);
  const calls = [];
  const fire = () =>
    gate.run(
      () => {
        calls.push('snap');
      },
      () => calls.push('feedback'),
      true,
    );
  gate.pressIn();
  const result = fire();
  assert.deepEqual(calls, ['snap', 'feedback']);
  await result;
  await fire();
  assert.equal(calls.length, 2);
  gate.pressIn();
  await fire();
  assert.equal(calls.length, 4);
});

test('busy and disabled controls reject touch and accessibility events', async () => {
  const gate = createShutterGate(photo);
  for (const state of [
    starting,
    stopping,
    { ...photo, busy: true },
    { ...photo, disabled: true },
  ]) {
    gate.update(state);
    gate.pressIn();
    await gate.run(assert.fail, assert.fail, true);
    await gate.run(assert.fail, assert.fail, false);
  }
});

test('permission prompt serializes starts and failure allows immediate retry', async () => {
  const gate = createShutterGate(video);
  let calls = 0;
  let deny;
  const request = () =>
    gate.run(
      () => {
        calls++;
        return new Promise((resolve) => {
          deny = resolve;
        });
      },
      assert.fail,
      false,
    );
  const first = request();
  gate.update({ ...video, disabled: true });
  gate.update(video);
  await request();
  assert.equal(calls, 1);
  deny();
  await first;
  await assert.rejects(
    gate.run(
      async () => {
        throw new Error('unavailable');
      },
      assert.fail,
      false,
    ),
    /unavailable/,
  );
  await gate.run(
    () => {
      calls++;
    },
    assert.fail,
    false,
  );
  assert.equal(calls, 2);
});

test('a confirmed recording enables stop even with a late start promise', async () => {
  const gate = createShutterGate(video);
  const sent = [];
  let started, stopped;
  const first = gate.run(
    () =>
      new Promise((resolve) => {
        started = resolve;
        sent.push('start');
      }),
    assert.fail,
    false,
  );
  gate.update(starting);
  await gate.run(assert.fail, assert.fail, false);
  gate.update(recording);
  const second = gate.run(
    () =>
      new Promise((resolve) => {
        stopped = resolve;
        sent.push('stop');
      }),
    assert.fail,
    false,
  );
  started();
  await first;
  await gate.run(assert.fail, assert.fail, false);
  gate.update(stopping);
  stopped();
  await second;
  await gate.run(assert.fail, assert.fail, false);
  gate.update(video);
  assert.deepEqual(sent, ['start', 'stop']);
});

test('interruption and mode changes invalidate held presses without blocking VoiceOver', async () => {
  const gate = createShutterGate(recording);
  gate.pressIn();
  gate.update(video);
  await gate.run(assert.fail, assert.fail, true);
  gate.pressIn();
  gate.update(photo);
  gate.update(video);
  await gate.run(assert.fail, assert.fail, true);
  let calls = 0;
  await gate.run(
    () => {
      calls++;
    },
    assert.fail,
    false,
  );
  assert.equal(calls, 1);
});
