import assert from 'node:assert/strict';
import test from 'node:test';
import { playTransition, replacementDirection } from '../src/components/motion/transitions.ts';
import { cameraFeedback, createHaptics } from '../src/utilities/hapticFeedback.ts';

test('rapid panel reversal ignores cancelled, late and duplicate completions', () => {
  let removed = 0;
  let stops = 0;
  const callbacks = [];
  function close() {
    return playTransition(
      {
        start(done) {
          callbacks.push(done);
        },
        stop() {
          stops++;
          callbacks.at(-1)({ finished: false });
        },
      },
      () => removed++,
    );
  }
  for (let i = 0; i < 20; i++) close()();
  close();
  for (const done of callbacks.slice(0, -1)) done({ finished: true });
  assert.equal(stops, 20);
  assert.equal(removed, 0);
  callbacks.at(-1)({ finished: true });
  callbacks.at(-1)({ finished: true });
  assert.equal(removed, 1);
});

test('continuous, repeated and reduced-motion values settle immediately', () => {
  assert.equal(replacementDirection(-1, 0, 200, 120, false), 1);
  assert.equal(replacementDirection(2, 1, 200, 120, false), -1);
  assert.equal(replacementDirection(2, 2, 200, 120, false), 0);
  assert.equal(replacementDirection(100, 200, 200, 120, true), 0);
  assert.equal(replacementDirection('bolt', 'bolt.fill', 200, 120, true), 0);
  for (let i = 0; i < 120; i++) assert.equal(replacementDirection(i, i + 1, 8, 120, false), 0);
});

test('haptics drop duplicates, rate limit across controls and never queue an overlap', async () => {
  const calls = [];
  let time = 0;
  let release;
  const feedback = createHaptics(
    (kind) => {
      calls.push(kind);
      return new Promise((resolve) => {
        release = resolve;
      });
    },
    () => true,
    () => time,
  );
  assert.equal(feedback.selection(), undefined);
  feedback.selection();
  release();
  await Promise.resolve();
  time = 49;
  feedback.medium();
  time = 79;
  feedback.selection();
  time = 80;
  feedback.selection();
  time = 900;
  feedback.error();
  release();
  await Promise.resolve();
  assert.deepEqual(calls, ['selection', 'selection']);
  feedback.error();
  release();
  await Promise.resolve();
  time = 1000;
  feedback.error();
  assert.deepEqual(calls, ['selection', 'selection', 'error']);
});

test('preferences, microphone capture and inactive apps silence every camera mapping', () => {
  let active = true;
  const calls = [];
  const feedback = createHaptics(
    async (kind) => {
      calls.push(kind);
    },
    () => active,
  );
  const trigger = () => Object.values(cameraFeedback).forEach((kind) => feedback[kind]());
  feedback.configure({ enabled: false, audioCaptureActive: false });
  trigger();
  feedback.configure({ enabled: true, audioCaptureActive: true });
  trigger();
  active = false;
  feedback.configure({ enabled: true, audioCaptureActive: false });
  trigger();
  assert.deepEqual(calls, []);
  active = true;
  feedback[cameraFeedback.exportSuccess]();
  assert.deepEqual(calls, ['success']);
});

test('missing haptic hardware or module does not throw or disable later feedback', async () => {
  let time = 0;
  const calls = [];
  const feedback = createHaptics(
    (kind) => {
      calls.push(kind);
      if (kind === 'light') throw new Error('module absent');
      return Promise.reject(new Error('unavailable'));
    },
    () => true,
    () => time,
  );
  for (const kind of ['light', 'warning', 'medium']) {
    feedback[kind]();
    await Promise.resolve();
    time += 500;
  }
  assert.deepEqual(calls, ['light', 'warning', 'medium']);
});
