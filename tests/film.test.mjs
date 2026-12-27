import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import test from 'node:test';

const read = (path) => readFileSync(path, 'utf8');
const film = read('modules/frame/ios/Film.swift');
const grade = read('modules/frame/ios/Grade.swift');

test('source inspection: optical effects share a linear interval and one highlight blur', () => {
  assert.match(grade, /film\.isEmpty \? result : film\.apply/);
  assert.match(film, /guard !isEmpty, shortEdge\.isFinite, shortEdge > 0 else \{ return input \}/);
  assert.match(
    film,
    /if bloom != nil \|\| halation != nil \|\| vignette != nil[\s\S]*CISRGBToneCurveToLinear[\s\S]*if bloom != nil \|\| halation != nil \{[\s\S]*diffuse\(image[\s\S]*if let vignette[\s\S]*CILinearToSRGBToneCurve[\s\S]*if let fade[\s\S]*if let grain, let noise/,
  );
  assert.equal(film.match(/applyingGaussianBlur/g)?.length, 1);
  assert.match(
    film,
    /Self\.highlights[\s\S]*highQualityDownsample:true[\s\S]*applyingGaussianBlur[\s\S]*down\.inverted\(\)[\s\S]*if let bloom[\s\S]*if let halation[\s\S]*Self\.darkReceiver/,
  );
  assert.doesNotMatch(film, /CIContext\(|\.render\(|waitUntilCompleted|createCGImage|CIBloom/);
});

test('reference curves keep the toe monotonic, grain balanced and vignette smooth', () => {
  assert.match(film, /Self\.polynomial\(lift,1-3\*lift,3\*lift,-lift\)/);
  assert.match(film, /Self\.polynomial\(0,4\*amount,-4\*amount,0\)/);
  assert.match(film, /Self\.polynomial\(1,0,-3\*depth,2\*depth\)/);
  const strength = (name) => {
    const line = film.split('\n').find((s) => s.includes('strength("' + name + '")'));
    return Number(line.split('*')[1]);
  };
  for (const dial of [0, 0.25, 0.5, 1]) {
    const lift = strength('Fade') * dial;
    const depth = strength('Vignette') * dial;
    const amount = strength('Grain') * dial;
    let lastValue = -1;
    let lastLight = 1;
    for (let code = 0; code <= 1024; code++) {
      const x = code / 1024;
      const value = x + lift * (1 - x) ** 3;
      const light = 1 - depth * x * x * (3 - 2 * x);
      const noise = amount * 4 * x * (1 - x);
      assert.ok(value > lastValue && value >= x && value <= 1);
      assert.ok(light <= lastLight && light > 0.3);
      assert.ok(noise >= 0 && noise <= 0.25);
      if (x === 0 || x === 1) assert.equal(noise, 0);
      if (x === 0) assert.ok(value <= 0.08);
      if (x === 0.5) assert.equal(noise, amount);
      lastValue = value;
      lastLight = light;
    }
  }
});

test('reference geometry: rotation and preview scaling preserve normalized blur and grain pitch', () => {
  assert.match(film, /let shortEdge = min\(rect\.width,rect\.height\)/);
  assert.match(film, /let ratio = min\(1,540 \/ shortEdge\)/);
  assert.match(film, /sigma:shortEdge \* ratio \/ 108/);
  assert.match(film, /max\(previewScale,shortEdge \/ 900\)/);
  assert.match(film, /grainPhase \?\? Self\.phase\(\)/);
  for (const [w, h] of [
    [1280, 720],
    [1080, 1920],
    [3840, 2160],
    [3024, 4032],
  ]) {
    for (const previewScale of [1, 0.75, 0.5, 0.2]) {
      const short = Math.min(w, h) * previewScale;
      const ratio = Math.min(1, 540 / short);
      const sigma = (short * ratio) / 108;
      const pitch = Math.max(previewScale, short / 900);
      assert.ok(sigma <= 5 && Math.abs(sigma / ratio / short - 1 / 108) < 1e-12);
      assert.ok(Math.abs(pitch / previewScale - Math.max(1, Math.min(h, w) / 900)) < 1e-12);
    }
  }
});

test('native Core Image: film gray patches, edge diffusion, falloff and paired noise', (t) => {
  if (process.platform !== 'darwin') return t.skip('Requires macOS Core Image and Swift');
  const input = [film, grade, read('tests/FilmChecks.swift')].join('\n');
  const result = spawnSync('swift', ['-'], { input, encoding: 'utf8' });
  if (result.error?.code === 'ENOENT') return t.skip('Swift interpreter unavailable');
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});
