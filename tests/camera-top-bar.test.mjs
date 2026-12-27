import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canSelectFormat,
  currentFormat,
  lightControl,
  recordingTime,
  topBarState,
  videoFormats,
} from '../src/features/camera/cameraFormats.ts';

const hd = '1920×1080 · 30';
const ultra = '3840×2160 · 60';
const caps = {
  flash: true,
  torch: true,
  formats: [ultra, hd, '1920×1080 · 24', '1920×1080 · 25'],
  modes: ['HDR', 'Apple Log'],
};

test('photo flash and video torch are independent and restricted to SDR', () => {
  assert.equal(lightControl(caps, false, 'SDR'), 'flash');
  assert.equal(lightControl(caps, true, 'SDR'), 'torch');
  assert.equal(lightControl({ flash: true }, true, 'SDR'), undefined);
  assert.equal(lightControl({ torch: true }, false, 'SDR'), undefined);
  for (const mode of caps.modes) assert.equal(lightControl(caps, true, mode), undefined);
});

test('only show confirmed settings as photo, video and direct modes change', () => {
  assert.deepEqual(currentFormat(false, 'SDR', ultra, caps), { label: 'JPEG' });
  assert.deepEqual(currentFormat(true, 'SDR', '', caps), { label: 'SDR' });
  assert.deepEqual(currentFormat(true, 'SDR', hd, caps), { label: '1080p', fps: 30 });
  assert.deepEqual(currentFormat(true, 'SDR', ultra, caps), { label: '4K', fps: 60 });
  assert.deepEqual(currentFormat(true, 'SDR', ultra, { formats: [hd] }), { label: 'SDR' });
  for (const mode of caps.modes)
    assert.deepEqual(currentFormat(true, mode, ultra, caps), { label: mode, fps: 30 });
});

test('format grid preserves native keys and does not invent unsupported combinations', () => {
  const { rows, rates } = videoFormats([...caps.formats, hd, 'not a format']);
  assert.deepEqual(rates, [24, 25, 30, 60]);
  const grid = new Map(rows);
  assert.equal(grid.size, 2);
  assert.equal(grid.get('1920×1080').get(30), hd);
  assert.equal(grid.get('3840×2160').get(60), ultra);
  assert.equal(grid.get('3840×2160').get(30), undefined);
  assert.equal(grid.get('1920×1080').get(60), undefined);
  assert.deepEqual(videoFormats(), { rates: [], rows: [] });
});

test('ignore repeat, unavailable, incompatible, non-Pro and locked selections', () => {
  assert.ok(canSelectFormat(ultra, hd, caps, true, 'SDR', true, false));
  assert.ok(!canSelectFormat(hd, hd, caps, true, 'SDR', true, false));
  assert.ok(!canSelectFormat('3840×2160 · 30', hd, caps, true, 'SDR', true, false));
  assert.ok(!canSelectFormat(ultra, hd, caps, false, 'SDR', true, false));
  assert.ok(!canSelectFormat(ultra, hd, caps, true, 'HDR', true, false));
  assert.ok(!canSelectFormat(ultra, hd, caps, true, 'SDR', false, false));
  assert.ok(!canSelectFormat(ultra, hd, caps, true, 'SDR', true, true));
});

test('recording closes all top actions, including direct modes, and preserves the elapsed clock', () => {
  const idle = { ready: true, recording: false, disabled: false, mode: 'SDR' };
  assert.deepEqual(topBarState(idle), { available: true, tools: true });
  assert.equal(topBarState({ ...idle, disabled: true }).available, false);
  assert.equal(topBarState({ ...idle, ready: false }).available, false);
  for (const mode of ['SDR', ...caps.modes]) {
    assert.deepEqual(topBarState({ ...idle, recording: true, mode }), {
      available: false,
      tools: false,
    });
  }
  assert.deepEqual([0, 9, 60, 3599, 3600, 3661].map(recordingTime), [
    '00:00:00',
    '00:00:09',
    '00:01:00',
    '00:59:59',
    '01:00:00',
    '01:01:01',
  ]);
});
