import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { URL } from 'node:url';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { recipeCollections as expected } from '../recipe-collections.mjs';
import { generate } from '../generator/cube-writer.mjs';
import { compile } from '../generator/pipeline.mjs';
import { parseCube } from '../cube-parser.mjs';
import { compare, measure } from './measure.mjs';

const root = new URL('../../../dist/calibration/', import.meta.url);
const out = new URL('audit/', root);
function registry() {
  const html = readFileSync(new URL('soft-portrait/index.html', root), 'utf8');
  const start = html.indexOf('{"reports":[');
  assert.ok(start >= 0, 'Missing studio data');
  const result = JSON.parse(html.slice(start, html.indexOf(';\n', start)));
  assert.equal(result.recipes.filter(Boolean).length, 36);
  return result;
}
const studio = registry();
const profiles = [];
const ids = new Set(),
  names = new Set();
for (const [group, folder, recipes] of expected) {
  const dir = new URL(folder + '/', root);
  assert.equal(recipes.length, 6);
  assert.deepEqual(
    readdirSync(dir)
      .filter((f) => f.endsWith('.cube'))
      .sort(),
    recipes.map((r) => r.id + '.cube').sort(),
  );
  for (const config of recipes) {
    const { id, name, version, family, input } = config;
    assert.ok(!ids.has(id) && !names.has(name) && name.trim(), id);
    ids.add(id);
    names.add(name);
    assert.equal(version, 1);
    assert.equal(input, 'sRGB');
    assert.equal(family === 'portrait' ? 'soft-portrait' : family, folder);
    const i = studio.recipes.findIndex((r) => r?.id === id);
    assert.deepEqual(studio.recipes[i], config, id);
    assert.equal(studio.groups[i], group);
    assert.equal(studio.reports[i].id, id);
    const file = readFileSync(new URL(id + '.cube', dir));
    const cube = parseCube(file.toString('utf8'));
    assert.equal(cube.title, name);
    assert.equal(cube.size, 33);
    assert.deepEqual([...cube.min], [0, 0, 0]);
    assert.deepEqual([...cube.max], [1, 1, 1]);
    assert.ok(file.length <= 32000000 && cube.data.length === 33 ** 3 * 3);
    assert.ok(
      Buffer.from(studio.data[i], 'base64').equals(Buffer.from(cube.data.buffer)),
      id + ' studio table',
    );
    const { text, stats } = generate(config, 33);
    assert.ok(file.equals(Buffer.from(text)), id + ' regeneration differs from existing bytes');
    const direct = compile(config);
    let serialization = 0,
      float32 = 0;
    // Independently traverse file order and re-evaluate every lattice coordinate.
    for (let n = 0; n < 33 ** 3; n++) {
      const point = direct([
        (n % 33) / 32,
        (Math.floor(n / 33) % 33) / 32,
        Math.floor(n / 1089) / 32,
      ]).rgb;
      for (let c = 0; c < 3; c++) {
        const v = cube.data[n * 3 + c];
        assert.ok(v >= 0 && v <= 1 && Number.isFinite(Math.fround(v)), id);
        serialization = Math.max(serialization, Math.abs(v - point[c]));
        float32 = Math.max(float32, Math.abs(Math.fround(v) - v));
      }
    }
    assert.ok(serialization <= 5.0001e-10, id + ' ordering or precision');
    const mono = config.monochrome.enabled;
    profiles.push({
      id,
      name,
      display: studio.reports[i].name,
      version,
      group,
      folder,
      mono,
      bytes: file.length,
      sha256: createHash('sha256').update(file).digest('hex'),
      serialization,
      float32,
      stats,
      cube,
      ...measure(cube, direct, mono),
    });
  }
  process.stdout.write(group + ' passed integrity checks\n');
}
assert.equal(new Set(profiles.map((p) => p.display)).size, 36);
const pairs = compare(profiles);
assert.equal(pairs.length, 630);
for (const p of profiles) delete p.cube;
mkdirSync(out, { recursive: true });
writeFileSync(new URL('results.json', out), JSON.stringify({ profiles, pairs }, null, 2) + '\n');
process.stdout.write('Verified ' + profiles.length + ' tables and ' + pairs.length + ' pairs\n');
