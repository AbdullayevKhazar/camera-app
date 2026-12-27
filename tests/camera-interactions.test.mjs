import test from 'node:test';
import assert from 'node:assert/strict';
import { dialUpdates } from '../src/components/controls/dialUpdates.ts';
import { createCameraValues } from '../src/features/camera/cameraValues.ts';

test('dial bursts keep the leading and newest sample, then flush release without a duplicate', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [];
  const dial = dialUpdates(0, (value) => {
    sent.push(value);
  });
  dial.move(0);
  for (let i = 1; i <= 100; i++) dial.move(i);
  assert.deepEqual(sent, [1]);
  t.mock.timers.tick(32);
  assert.deepEqual(sent, [1, 100]);
  dial.move(90);
  dial.finish(80);
  dial.finish(75);
  t.mock.timers.tick(1000);
  assert.deepEqual(sent, [1, 100, 80]);
});

test('a slow native control has one pending value and release precedes a subsequent action', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [];
  const first = Promise.withResolvers();
  const dial = dialUpdates(100, (value) => {
    sent.push(value);
    return first.promise;
  });
  dial.move(120);
  for (let i = 121; i < 200; i++) {
    dial.move(i);
    t.mock.timers.tick(32);
  }
  assert.deepEqual(sent, [120]);
  dial.finish(210);
  sent.push('snap');
  first.resolve();
  await Promise.resolve();
  t.mock.timers.tick(1000);
  assert.deepEqual(sent, [120, 210, 'snap']);
});

test('delayed completion drains the most recent choice and termination keeps it exactly once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [];
  const delayed = Promise.withResolvers();
  const dial = dialUpdates(0, (value) => {
    sent.push(value);
    return delayed.promise;
  });
  dial.move(-0.25);
  dial.move(-0.5);
  dial.move(-0.75);
  t.mock.timers.tick(50);
  delayed.resolve();
  await Promise.resolve();
  dial.finish();
  assert.deepEqual(sent, [-0.25, -0.75]);
});

test('a cancelled dial cannot write to the next control after timers or a rejected command', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const sent = [];
  const first = Promise.withResolvers();
  const old = dialUpdates(0, (value) => {
    sent.push(value);
    return first.promise;
  });
  old.move(1);
  old.move(2);
  old.cancel();
  const next = dialUpdates(0, (value) => {
    sent.push(value);
  });
  next.move(3);
  next.move(4);
  next.finish();
  old.finish(5);
  first.reject(new Error('Camera switched'));
  await Promise.resolve();
  t.mock.timers.tick(1000);
  assert.deepEqual(sent, [1, 3, 4]);
});

test('manual input keeps the grade stable and film snapshots stay immutable across reset', () => {
  const values = createCameraValues();
  const original = values.effects();
  const changes = [];
  const unsubscribe = values.subscribe(() => changes.push(values.mix()));
  for (const key of ['ISO', 'EV', 'Focus', 'Kelvin', 'Shutter ms']) {
    values.setManual(key, 5);
    assert.equal(values.manual(key), 5);
    assert.equal(values.effects(), original);
  }
  values.resetManual();
  assert.equal(values.manual('ISO'), undefined);
  values.setEffect('Grain', 0.25);
  const snapshot = values.effects();
  values.setMix(0);
  values.setMix(0);
  values.setEffect('Grain', 0.25);
  assert.equal(values.effects(), snapshot);
  assert.equal(values.hasEffects(), true);
  values.setEffect('Grain', 0);
  assert.equal(values.hasEffects(), false);
  values.resetFilm();
  values.setEffect('Temperature', -0.4);
  values.resetFilm();
  assert.deepEqual(snapshot, { Grain: 0.25 });
  assert.deepEqual(original, {});
  assert.deepEqual(values.effects(), {});
  assert.equal(values.mix(), 0);
  assert.equal(changes.length, 11);
  unsubscribe();
  values.setMix(0.5);
  assert.equal(changes.length, 11);
  assert.equal(createCameraValues().mix(), 1);
});
