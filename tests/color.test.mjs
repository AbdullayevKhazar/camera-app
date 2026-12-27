import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkRGB,
  decodeSRGB,
  encodeSRGB,
  linearLuminance,
  relativeLuminance,
  encodedLuma,
  chroma,
  saturation,
  gradient,
  grayscale,
} from '../scripts/color/color-space.mjs';
import { parseCube } from '../scripts/color/cube-parser.mjs';
import { identityCube, sampleCube, applyIntensity } from '../scripts/color/cube-sampler.mjs';
import { measureCube, similarity } from '../scripts/color/color-metrics.mjs';
import { audit, compareBaseline, readBaseline } from '../scripts/color/validation.mjs';

function close(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + ' vs ' + expected);
}

function rgbClose(actual, expected) {
  assert.equal(actual.length, 3);
  for (let c = 0; c < 3; c++) close(actual[c], expected[c]);
}

test('sRGB breakpoints, code round trips and distinct linear and encoded measures', () => {
  close(decodeSRGB(0.04045), 0.04045 / 12.92);
  close(encodeSRGB(0.0031308), 0.0031308 * 12.92);
  close(decodeSRGB(0.5), 0.21404114048223255);
  close(encodeSRGB(0.18), 0.46135612950044164);
  for (let i = 0; i <= 255; i++) {
    close(encodeSRGB(decodeSRGB(i / 255)), i / 255);
    close(decodeSRGB(encodeSRGB(i / 255)), i / 255);
  }
  // Published sRGB breakpoints are rounded, with a small discontinuity.
  close(encodeSRGB(decodeSRGB(0.04045)), 0.04045, 3e-8);
  close(linearLuminance([0, 1, 0]), 0.7152);
  close(encodedLuma([0.5, 0.5, 0.5]), 0.5);
  close(relativeLuminance([0.5, 0.5, 0.5]), 0.21404114048223255);
  close(chroma([0.8, 0.4, 0.2]), 0.6);
  close(saturation([0.8, 0.4, 0.2]), 0.75);
  assert.equal(saturation([0, 0, 0]), 0);
});

test('normalized RGB rejects non-finite, incomplete and out-of-domain samples', () => {
  for (const bad of [-1e-10, 1 + Number.EPSILON, Infinity, -Infinity, NaN, '0']) {
    assert.throws(() => checkRGB([0, bad, 1]));
    assert.throws(() => decodeSRGB(bad));
    assert.throws(() => encodeSRGB(bad));
    assert.throws(() => applyIntensity(null, [0, 0, 0], bad));
  }
  assert.throws(() => checkRGB([0, 1]));
  assert.throws(() => Array.from(grayscale(0)));
  assert.deepEqual(Array.from(grayscale(2)), [
    [0, 0, 0],
    [0.5, 0.5, 0.5],
    [1, 1, 1],
  ]);
  assert.deepEqual(Array.from(gradient([0, 0, 1], [1, 0.5, 0], 2))[1], [0.5, 0.25, 0.5]);
  rgbClose(Array.from(gradient(new Uint8Array(3), [1, 1, 1], 2))[1], [0.5, 0.5, 0.5]);
});

// Hand-listed red-fastest corners encode (G, 1-B, R*G*B).
// Off-grid checks require a genuine three-axis interpolation.
const corners = `0 1 0
0 1 0
1 1 0
1 1 0
0 0 0
0 0 0
1 0 0
1 0 1`;
const asymmetric = parseCube('LUT_3D_SIZE 2\n' + corners);
const intensities = [0, 0.25, 0.5, 0.75, 1];

test('asymmetric corners distinguish red and blue axes, output ordering and trilinear weights', () => {
  rgbClose(sampleCube(asymmetric, [1, 0, 0]), [0, 1, 0]);
  rgbClose(sampleCube(asymmetric, [0, 0, 1]), [0, 0, 0]);
  rgbClose(sampleCube(asymmetric, [0.2, 0.4, 0.7]), [0.4, 0.3, 0.056]);
  assert.throws(() => sampleCube(asymmetric, [0, 0, 1.01]));
});

test('metadata, comments, scientific notation and non-unit axes map independently', () => {
  const cube = parseCube(
    [
      '# fixture',
      'TITLE "test # 1" # comment',
      'DOMAIN_MIN -1 2 0',
      'LUT_3D_SIZE 2',
      'DOMAIN_MAX 1 6 1e1',
      corners + ' # final corner',
    ].join('\r\n'),
  );
  assert.equal(cube.title, 'test # 1');
  rgbClose(sampleCube(cube, [-1, 2, 0]), [0, 1, 0]);
  rgbClose(sampleCube(cube, [1, 6, 10]), [1, 0, 1]);
  rgbClose(sampleCube(cube, [-0.6, 3.6, 7]), [0.4, 0.3, 0.056]);
  assert.throws(() => measureCube(cube), /unit input/);
});

test('invalid headers, entry counts, domains, numbers and unsupported transforms fail closed', () => {
  const valid = 'LUT_3D_SIZE 2\n' + corners;
  for (const prefix of [
    'LUT_1D_SIZE 2',
    'LUT_3D_INPUT_RANGE 0 1',
    'TITLE unquoted',
    'LUT_3D_SIZE 2',
    'DOMAIN_MAX 1 1 0',
    'DOMAIN_MIN 0 2 0',
    'DOMAIN_MIN 0 NaN 0',
    'DOMAIN_MAX 1 1',
    'DOMAIN_MIN 0 0 0\nDOMAIN_MIN 0 0 0',
  ])
    assert.throws(() => parseCube(prefix + '\n' + valid), undefined, prefix);
  for (const size of ['1', '66', '2.0', '2 extra', '-2'])
    assert.throws(() => parseCube('LUT_3D_SIZE ' + size + '\n' + corners));
  for (const bad of ['NaN', '1e500', 'Infinity', '1px', '0xff', '0 1', ''])
    assert.throws(() => parseCube(valid.replace('0 1 0', '0 ' + bad + ' 0')));
  for (const bad of [corners, valid.slice(0, -6), valid + '\n1 1 1', valid + '\nDOMAIN_MAX 1 1 1'])
    assert.throws(() => parseCube(bad));
  assert.throws(() => measureCube(parseCube(valid.replace('0 1 0', '0 1.01 0'))), /domain/);
});

for (const size of [17, 33, 65]) {
  test(
    size +
      '³ identity preserves corners, faces, lattice nodes and seeded interior samples at all mixes',
    () => {
      const cube = identityCube(size);
      const points = [
        [0, 0, 0],
        [1, 1, 1],
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
        [0.5, 0.5, 0.5],
        [0, 0.21, 1],
        [1, 0.37, 0.92],
        [1 / (size - 1), 0.5, 1 - 1 / (size - 1)],
        [Number.EPSILON, 0, 1 - Number.EPSILON],
      ];
      let state = 0x5a17;
      const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
      for (let i = 0; i < 512; i++) points.push([random(), random(), random()]);
      for (const p of points)
        for (const mix of intensities) rgbClose(applyIntensity(cube, p, mix), p);
    },
  );
}

test('opaque encoded RGB dissolve bypasses at zero and reaches the cube at full strength', () => {
  const input = [0.2, 0.4, 0.7],
    target = [0.4, 0.3, 0.056];
  assert.equal(applyIntensity(null, input, 0), input);
  for (const mix of intensities)
    rgbClose(
      applyIntensity(asymmetric, input, mix),
      input.map((x, c) => (1 - mix) * x + mix * target[c]),
    );
  assert.deepEqual(applyIntensity(asymmetric, input, 1), sampleCube(asymmetric, input));
});

test('metrics distinguish naturally saturated boundaries from an interior channel hit', () => {
  const identity = identityCube(3);
  const { metrics: m, gradients } = measureCube(identity);
  assert.equal(m.interiorHits, 0);
  assert.equal(m.hits, 26);
  assert.equal(m.grayLevels, 256);
  assert.equal(m.reversals, 0);
  assert.equal(m.grayFalls, 0);
  assert.equal(m.flatEdges, 0);
  close(m.shadowSeparation, 1);
  close(m.highlightCompression, 0);
  close(m.chartChroma, 1);
  close(m.chartSaturation, 1);
  assert.equal(gradients.blue.longestFlat, 0);
  const clipped = identityCube(3);
  clipped.data[13 * 3] = 1;
  const { metrics } = measureCube(clipped);
  assert.equal(metrics.interiorPercent, 100);
  assert.deepEqual(metrics.interiorHitsRGB, [1, 0, 0]);
  assert.equal(metrics.flatEdges, 1);
  const dark = identityCube(3);
  dark.data.fill(0);
  assert.equal(measureCube(dark).gradients.gray.longestFlat, 1024);
  // Every blue-axis edge loses 0.7152 of green luminance. Even the white
  // input corner only recovers 0.0722 through the R*G*B output channel.
  assert.deepEqual(measureCube(asymmetric).metrics.reversalsRGB, [0, 0, 4]);
  assert.deepEqual(similarity(identity, identity), { rms: 0, peak: 0 });
  close(similarity(identity, clipped).rms, (255 * 0.5) / 9);
});

test('deterministic catalogue matches the reviewed baseline and flags unreviewed drift', () => {
  const report = audit();
  assert.deepEqual(audit(), report);
  const baseline = readBaseline();
  assert.deepEqual(compareBaseline(report.baseline, baseline), []);
  assert.equal(report.pairs.length, 231);
  assert.deepEqual(report.baseline.summary, {
    profiles: 22,
    clipping: 12,
    reversing: 12,
    grayFalls: 0,
  });
  const p = report.baseline.profiles;
  assert.deepEqual(
    [p.Chrome.interiorHits, p['Tokyo Night'].interiorHits, p['Golden Hour'].interiorHits],
    [12004, 9504, 6503],
  );
  assert.equal(report.samples.Chrome.gradients.blue.longestFlat, 224);
  assert.equal(p.Chrome.reversals, 21033);
  assert.equal(p.Pearl.nearest.id, 'Soft Portrait');
  p.Chrome.interiorHits++;
  delete p.Noir;
  report.baseline.methodology = 'unknown';
  assert.deepEqual(compareBaseline(report.baseline, baseline), [
    'Baseline methodology changed',
    'Chrome interiorHits: expected 12004, received 12005',
    'Noir: missing profile',
  ]);
});
