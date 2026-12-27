import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import test from 'node:test';
import { parseCube } from '../scripts/color/cube-parser.mjs';
import { applyIntensity, sampleCube } from '../scripts/color/cube-sampler.mjs';
import { cameraLooks, profiles } from '../src/features/filters/catalog.ts';
import { looks } from '../src/features/filters/looks.ts';
import { createLookRequests, reelOrder } from '../src/features/filters/reel.ts';
import { createCameraValues } from '../src/features/camera/cameraValues.ts';
import { dialUpdates } from '../src/components/controls/dialUpdates.ts';

const read = (path) => readFileSync(path, 'utf8');
const swift = (name) => read('modules/frame/ios/' + name + '.swift');
const library = cameraLooks(looks);
const point = [0.75, 0.375, 0.125];
const table = (filename) => parseCube(read('modules/frame/ios/Profiles/' + filename));

test('selection and thumbnail stems resolve all 36 profiles separately from legacy looks', async () => {
  const items = reelOrder(looks, library.profileIds);
  assert.equal(items.length, 59);
  assert.equal(new Set(items).size, 59);
  assert.equal(items.indexOf(''), 29);
  assert.equal(library.resolve('').resource, '');
  assert.equal(library.resolve('file:///cache/' + profiles[0].resourceFilename), undefined);
  const requests = createLookRequests();
  for (const p of profiles) {
    const entry = library.resolve(p.id);
    assert.ok(items.includes(p.id));
    assert.equal(entry.title, p.displayName);
    assert.equal(entry.resource + '.cube', p.resourceFilename);
    assert.equal(entry.premium, p.access === 'premium');
    assert.equal(library.resolve(entry.resource), undefined);
    const result = await requests.select(
      {
        async look(resource, id) {
          assert.equal(id, p.id);
          assert.equal(resource, entry.resource);
          return id;
        },
      },
      p.id,
      entry.resource,
    );
    assert.deepEqual(result, { applied: p.id, failed: false });
  }
  for (const legacy of looks) {
    assert.equal(library.resolve(legacy).resource, legacy);
    assert.equal(library.resolve(legacy).premium, !['Cinema 35', 'Tokyo Night'].includes(legacy));
    if (profiles.some((p) => p.displayName === legacy))
      assert.match(library.resolve(legacy).title, /Legacy/);
  }
});

test('only latest switch confirms, failed loads reconcile native state, cancellation ignores late completions', async () => {
  const requests = createLookRequests();
  const pending = [];
  const engine = {
    look: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
  };
  const select = (id) => requests.select(engine, id, library.resolve(id).resource);
  const first = select('cinema-35');
  const next = select('chrome-street');
  const last = select('tokyo-night');
  pending[1].reject(new Error('obsolete'));
  assert.equal(await next, undefined);
  assert.equal(requests.pending(), true);
  pending[2].resolve('tokyo-night');
  assert.deepEqual(await last, { applied: 'tokyo-night', failed: false });
  pending[0].resolve('cinema-35');
  assert.equal(await first, undefined);
  assert.equal(requests.pending(), false);
  // The next native commit succeeded before its JS acknowledgement. A missing
  // candidate must restore that committed ID instead of the older JS label.
  const committed = select('noir-silver');
  const missing = select('honey');
  pending[3].resolve('noir-silver');
  pending[4].resolve('noir-silver');
  assert.equal(await committed, undefined);
  assert.deepEqual(await missing, { applied: 'noir-silver', failed: true });
  const original = select('');
  pending[5].resolve('');
  assert.deepEqual(await original, { applied: '', failed: false });
  const late = select('cinema-teal');
  requests.cancel();
  pending[6].resolve('cinema-teal');
  assert.equal(await late, undefined);
  assert.equal(requests.pending(), false);
});

test('mix coalesces to the final normalized value without changing film or loading another LUT', () => {
  const values = createCameraValues();
  values.setEffect('Contrast', 0.2);
  const original = values.effects();
  const changes = [];
  values.subscribe(() => changes.push(values.mix()));
  const dial = dialUpdates(1, values.setMix);
  for (const v of [0.9, 0.8, 0.5, 0.25]) dial.move(v);
  dial.finish(0);
  dial.move(1);
  assert.deepEqual(changes, [0.9, 0]);
  values.setMix(-2);
  values.setMix(NaN);
  assert.equal(values.mix(), 0);
  values.setMix(2);
  assert.equal(values.mix(), 1);
  assert.equal(values.effects(), original);
});

test('offline reference checks encoded sRGB single blends at five intensities for all shipped tables', () => {
  for (const p of profiles) {
    const cube = table(library.resolve(p.id).resource + '.cube');
    const target = sampleCube(cube, point);
    for (const mix of [0, 0.25, 0.5, 0.75, 1]) {
      const actual = applyIntensity(cube, point, mix);
      actual.forEach((v, c) =>
        assert.ok(Math.abs(v - ((1 - mix) * point[c] + mix * target[c])) < 1e-12, p.id),
      );
    }
  }
});

test('source inspection: single session commit, independent film, immutable capture and writer reuse', () => {
  const frame = swift('FrameModule');
  const grade = swift('Grade');
  const movie = swift('Movie');
  const photo = swift('Photo');
  const select = frame.split('func selectLook(')[1].split('let session =')[0];
  assert.match(
    select,
    /loader\.async[\s\S]+Grade\.load\(name\)[\s\S]+self\.queue\.async[\s\S]+self\.selection == token, let cube[\s\S]+self\.grade\.look = Grade\.Look\(id:id, cube:cube\)/,
  );
  assert.doesNotMatch(select, /startRunning|stopRunning|configure\(|reset\(/);
  assert.match(grade, /let id: String\s+let cube: Cube/);
  assert.match(grade, /\.workingColorSpace: Self\.space/);
  assert.match(
    grade,
    /if let look, mix > 0[\s\S]*look\.cube\.apply\(source\)[\s\S]*CIDissolveTransition[\s\S]*film\.apply\(result/,
  );
  assert.equal(grade.match(/CIDissolveTransition/g).length, 1);
  assert.match(photo, /let grade: Grade[\s\S]+let mirrored: Bool/);
  assert.match(
    photo,
    /grade = request\.grade[\s\S]+grade\.apply\(source\)[\s\S]+data\.write\(to:files\.original/,
  );
  const screen = read('src/features/camera/CameraScreen.tsx');
  assert.match(screen, /engine\.snap\(values\.mix\(\)\)/);
  assert.match(screen, /engine\.startRecording\(id, values\.mix\(\)\)/);
  assert.match(movie, /let grade: Grade[\s\S]+Recording\(grade:grade\.forCapture\(mix:mix\)/);
  assert.match(frame, /Feed\(grade:recording\?\.grade \?\? grade/);
  assert.match(frame, /grade:rendered == nil \? grade : nil/);
  assert.match(
    movie,
    /if let clean, processed[\s\S]+render\(input,to:original[\s\S]+render\(grade\.apply\(input\),to:buffer[\s\S]*colorSpace:Movie\.space/,
  );
  assert.match(movie, /if mode != "SDR" \{ try startDirect\(\); return \}/);
  assert.doesNotMatch(swift('Direct'), /grade\.apply|Grade\.load/);
});

test('source inspection: visible full-strength thumbnails use the common resolver and reduced source', () => {
  const strip = read('src/features/filters/LookReel.tsx');
  assert.match(
    strip,
    /library\.resolve\(item\)[\s\S]+resource=\{entry\.resource\}[\s\S]+Thumbnail look=\{resource\}/,
  );
  assert.match(
    swift('Thumbnail'),
    /visible\.allObjects\.filter[\s\S]+CIImage\(cgImage:pixels\)[\s\S]+Grade\.load\(name\)[\s\S]+cube\.apply\(base\)/,
  );
  assert.match(swift('Grade'), /ready\.removeAll\(\)[\s\S]+cost = 0[\s\S]+load\.cacheable = false/);
});

test('native Core Image: compare real 33³ grade output with offline nodes on Apple hosts', (t) => {
  if (process.platform !== 'darwin') return t.skip('Requires macOS Core Image and Swift');
  const calls = [...profiles.map((p) => p.id), ...looks].map((id) => {
    const filename = library.resolve(id).resource + '.cube';
    const path = 'modules/frame/ios/' + (looks.includes(id) ? 'Looks/' : 'Profiles/') + filename;
    const target = sampleCube(parseCube(read(path)), point);
    return 'try verifyGrade("' + id + '","' + path + '",' + JSON.stringify(target) + ')';
  });
  const input = [swift('Film'), swift('Grade'), read('tests/GradeChecks.swift'), ...calls].join(
    '\n',
  );
  const result = spawnSync('swift', ['-'], { input, encoding: 'utf8' });
  if (result.error?.code === 'ENOENT') return t.skip('Swift interpreter unavailable');
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});
