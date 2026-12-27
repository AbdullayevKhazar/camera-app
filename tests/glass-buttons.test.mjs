import test from 'node:test';
import assert from 'node:assert/strict';
import { buttonState } from '../src/components/glass/buttonState.ts';

test('a successful button press dispatches exactly one action', () => {
  for (const variant of ['default', 'selected', 'prominent', 'destructive']) {
    let count = 0;
    const button = buttonState({ variant, onPress: () => count++ });
    assert.equal(count, 0);
    button.press();
    assert.equal(count, 1);
    button.press();
    assert.equal(count, 2);
    assert.equal(button.destructive, variant === 'destructive');
    assert.equal(button.selected, variant === 'selected');
  }
});

test('disabled prop and disabled variant suppress actions even if a press reaches JS', () => {
  for (const disabled of [{ disabled: true }, { variant: 'disabled' }]) {
    for (const action of [
      { onPress: assert.fail },
      { selected: true, onValueChange: assert.fail },
    ]) {
      const button = buttonState({ ...action, ...disabled });
      assert.equal(button.disabled, true);
      assert.equal(button.prominent, false);
      button.press();
    }
  }
});

test('toggle proposes one change per press and waits for the parent to accept it', () => {
  const changes = [];
  const onValueChange = (next) => changes.push(next);
  const off = buttonState({ selected: false, onValueChange });
  off.press();
  assert.equal(off.selected, false);
  assert.deepEqual(changes, [true]);
  off.press();
  const on = buttonState({ selected: true, onValueChange });
  on.press();
  assert.equal(on.selected, true);
  assert.deepEqual(changes, [true, true, false]);
});

test('controlled filter selection never toggles itself or calls another action', () => {
  const requests = [];
  const make = (selected) => buttonState({ selected, onPress: () => requests.push('Mono') });
  const inactive = make(false);
  inactive.press();
  assert.equal(inactive.selected, false);
  const active = make(true);
  active.press();
  assert.equal(active.selected, true);
  assert.equal(active.prominent, true);
  assert.deepEqual(requests, ['Mono', 'Mono']);
});
