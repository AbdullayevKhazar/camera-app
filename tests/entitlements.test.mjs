import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { access, week } from '../src/features/purchases/access.ts';
import {
  cameraLooks,
  canCaptureLook,
  collections,
  profiles,
} from '../src/features/filters/catalog.ts';
import { looks } from '../src/features/filters/looks.ts';
import { createLookRequests, reelOrder } from '../src/features/filters/reel.ts';

const free = cameraLooks(looks);
const read = (path) => readFileSync(path, 'utf8');
const swift = (file) => read('modules/frame/ios/' + file + '.swift');
const first = '2026-01-01T00:00:00Z';
const start = Date.parse(first);
const end = start + week;

test('all bundled previews resolve without Pro, with six free collection captures and two free legacy captures', () => {
  const order = reelOrder(looks, free.profileIds);
  assert.equal(order.length, 59);
  assert.equal(new Set(order).size, 59);
  const unlocked = order.filter((id) => canCaptureLook(free.resolve(id), 0, start));
  assert.deepEqual(
    unlocked.sort(),
    [
      '',
      'Cinema 35',
      'Tokyo Night',
      'soft-portrait-a',
      'cinema-35',
      'golden-hour',
      'chrome-classic',
      'tokyo-night',
      'noir-classic',
    ].sort(),
  );
  for (const c of collections) {
    const group = profiles.filter((p) => p.collectionId === c.id);
    assert.equal(group.filter((p) => unlocked.includes(p.id)).length, 1);
    assert.equal(group.filter((p) => free.resolve(p.id).premium).length, 5);
  }
  for (const id of order) {
    assert.ok(free.resolve(id));
    assert.equal(canCaptureLook(free.resolve(id), end, start), true);
  }
  assert.equal(canCaptureLook(free.resolve(''), 0, start, true), false);
  assert.equal(canCaptureLook(free.resolve('unknown'), end, start), false);
  for (const id of ['file:///import.cube', 'file:///tmp/Noir.lut33', '../Noir', '/tmp/Noir.cube']) {
    assert.equal(free.resolve(id), undefined);
    assert.equal(canCaptureLook(free.resolve(id), end, start), false);
  }
});

test('trial, subscriptions, lifetime and revoked grants gate the exact shutter time', () => {
  const entry = free.resolve('noir-silver');
  const trial = access(first, first, start);
  assert.equal(trial.until, end);
  assert.equal(canCaptureLook(entry, trial.until, end - 1), true);
  assert.equal(canCaptureLook(entry, trial.until, end), false);
  const customer = { isActive: true, expirationDate: new Date(end + 2000).toISOString() };
  const paid = access(first, first, start, customer);
  assert.equal(paid.until, end + 2000);
  assert.equal(canCaptureLook(entry, paid.until, end + 1999), true);
  assert.equal(canCaptureLook(entry, paid.until, end + 2000), false);
  assert.equal(
    access(first, first, start, {
      ...customer,
      expirationDate: new Date(start + 500).toISOString(),
    }).until,
    end,
  );
  assert.equal(access(first, first, end, { ...customer, isActive: false }).until, 0);
  assert.equal(
    access(first, first, end, { ...customer, expirationDate: null }).until,
    Number.MAX_SAFE_INTEGER,
  );
  assert.equal(access('', '', end).until, 0);
});

test('gate tracks the committed look even after failed, pending and superseded previews', async () => {
  const selection = createLookRequests();
  const apply = (id, result) =>
    selection.select({ look: async () => result }, id, free.resolve(id).resource);
  const allowed = () =>
    !selection.pending() && canCaptureLook(free.resolve(selection.applied()), 0, start);
  assert.equal(allowed(), true);
  const preview = apply('honey', 'honey');
  assert.equal(allowed(), false);
  await preview;
  assert.equal(allowed(), false);
  await apply('cinema-35', 'honey');
  assert.equal(allowed(), false);
  let resolve;
  const delayed = apply(
    'cinema-gold',
    new Promise((done) => {
      resolve = done;
    }),
  );
  await apply('', '');
  resolve('cinema-gold');
  await delayed;
  assert.equal(allowed(), true);
});

test('native free resource pins match the catalog exactly and cannot alias a premium resource', () => {
  const pins = Object.fromEntries(
    [...swift('CaptureAccess').matchAll(/"([^"]+)":"([^"]+)"/g)].map(([, id, stem]) => [id, stem]),
  );
  const expected = Object.fromEntries(
    [...looks, ...free.profileIds]
      .filter((id) => !free.resolve(id).premium)
      .map((id) => [id, free.resolve(id).resource]),
  );
  assert.deepEqual(pins, expected);
  assert.match(swift('FrameModule'), /CaptureAccess\.free\[id\].*\$0 == name/);
});

test('source inspection: require access before permission and recheck after permission without gating stop or saved files', () => {
  const screen = read('src/features/camera/CameraScreen.tsx');
  const record = screen.split('async function record()')[1].split('const [caps')[0];
  assert.match(
    record,
    /!recording &&[\s\S]*!authorizeCapture\(\)[\s\S]*await microphone\.requestPermission\(\)[\s\S]*!authorizeCapture\(\)[\s\S]*if \(recording\) await engine\.stopRecording\(id\)[\s\S]*engine\.startRecording/,
  );
  assert.match(screen, /async function shoot\(\)[\s\S]*!authorizeCapture\(\)[\s\S]*engine\.snap/);
  assert.match(screen, /if \(s\.file\) \{\s*void save\(s\.file, s\.original\)/);
  assert.match(
    screen,
    /values\.resetFilm\(\)[\s\S]*values\.resetManual\(\)[\s\S]*values\.clearCustomExposure\(\)/,
  );
  assert.match(swift('Photo'), /self\.captureAuthorized[\s\S]*PhotoRequest\(id:/);
  assert.match(swift('Movie'), /guard canCapture, captureAuthorized[\s\S]*try startDirect/);
  assert.doesNotMatch(swift('Movie').split('func stopRecording')[1], /captureAuthorized|proActive/);
});

test('source inspection: downgrade waits for capture completion and removes restricted settings', () => {
  const policy = swift('CaptureAccess');
  assert.match(policy, /recording != nil \|\| directURL != nil \|\| finishing \|\| capturing/);
  assert.match(policy, /selectedFormat = nil[\s\S]*mode = "SDR"/);
  assert.match(policy, /manualValues = manualValues.filter/);
  assert.doesNotMatch(policy, /grade\.look = nil/);
  assert.doesNotMatch(policy, /stopMovie|stopDirect|stopRunning|removeItem/);
  const session = swift('Session');
  assert.match(session, /func resumeAfterCapture[\s\S]*accessResetPending[\s\S]*reconcileSession/);
  assert.match(
    session,
    /guard !captureInProgress else \{ return \}\s*prepareFreeConfiguration\(\)/,
  );
  assert.match(session, /try applyControl\("Auto",0,to:device\)/);
});
