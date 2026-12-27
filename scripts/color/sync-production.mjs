import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { URL, fileURLToPath, pathToFileURL } from 'node:url';
import { collections, profiles } from '../../src/features/filters/catalog.ts';
import { looks } from '../../src/features/filters/looks.ts';
import { recipeCollections } from './recipe-collections.mjs';
import { generate } from './generator/cube-writer.mjs';
import { parseCube } from './cube-parser.mjs';
import { measureCube } from './color-metrics.mjs';

const directory = fileURLToPath(new URL('../../modules/frame/ios/Profiles/', import.meta.url));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function validateCatalog(entries) {
  assert.equal(collections.length, 6);
  assert.deepEqual(
    collections,
    recipeCollections.map(([name, id]) => ({ id, name })),
  );
  assert.equal(entries.length, 36, 'Expected 36 approved profiles');
  const sources = new Map();
  for (const [, collectionId, recipes] of recipeCollections) {
    assert.equal(recipes.length, 6, collectionId);
    for (const recipe of recipes) {
      assert.ok(!sources.has(recipe.id), 'Duplicate recipe ' + recipe.id);
      sources.set(recipe.id, { collectionId, recipe });
    }
  }
  const ids = new Set(looks.map((name) => name.toLowerCase()).concat('original'));
  const hashes = new Set();
  for (const [i, p] of entries.entries()) {
    assert.match(p.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(!ids.has(p.id), 'Duplicate or reserved ID ' + p.id);
    ids.add(p.id);
    const source = sources.get(p.id);
    assert.ok(source, 'Missing recipe ' + p.id);
    const { collectionId, recipe } = source;
    assert.equal(p.collectionId, collectionId, p.id);
    assert.equal(p.displayName, recipe.name, p.id);
    assert.equal(p.sortOrder, i + 1, p.id);
    assert.equal(p.recipeVersion, recipe.version, p.id);
    assert.equal(p.dimension, 33, p.id);
    assert.equal(recipe.input, 'sRGB', p.id);
    assert.equal(p.inputColorSpace, 'encoded SDR sRGB', p.id);
    assert.ok(['free', 'premium'].includes(p.access), 'Invalid access for ' + p.id);
    assert.match(p.sha256, /^[0-9a-f]{64}$/);
    assert.ok(!hashes.has(p.sha256), 'Duplicate fingerprint ' + p.id);
    hashes.add(p.sha256);
    assert.equal(
      p.resourceFilename,
      'frame-' + p.id + '-v' + p.recipeVersion + '-' + p.sha256.slice(0, 16) + '.cube',
      p.id,
    );
  }
  for (const { id } of collections) {
    assert.equal(
      entries.filter((p) => p.collectionId === id && p.access === 'free').length,
      1,
      'Expected one free profile for ' + id,
    );
  }
  return sources;
}

function render(p, recipe) {
  const { text, stats } = generate(recipe, p.dimension);
  assert.equal(digest(text), p.sha256, 'Unapproved recipe output for ' + p.id);
  const cube = parseCube(text);
  assert.equal(cube.title, recipe.name, p.id);
  assert.equal(cube.size, p.dimension, p.id);
  assert.deepEqual([...cube.min, ...cube.max], [0, 0, 0, 1, 1, 1], p.id);
  assert.ok(
    cube.data.every((v) => v >= 0 && v <= 1),
    'Invalid SDR samples for ' + p.id,
  );
  const { metrics } = measureCube(cube);
  assert.equal(
    stats.clamps + metrics.interiorHits + metrics.reversals + metrics.grayFalls,
    0,
    'Clipping or luminance regression for ' + p.id,
  );
  return text;
}

// Check the entire destination before creating anything. Never overwrite an existing file.
export function syncProduction(dir, checkOnly = false) {
  const sources = validateCatalog(profiles);
  const manifest = JSON.stringify({ collections, profiles }, null, 2) + '\n';
  const pins = new Map(profiles.map((p) => [p.resourceFilename, p.sha256]));
  pins.set('manifest.json', digest(manifest));
  const present = new Set();
  if (existsSync(dir)) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      assert.ok(entry.isFile() && pins.has(entry.name), 'Unexpected resource ' + entry.name);
      assert.equal(
        digest(readFileSync(join(dir, entry.name))),
        pins.get(entry.name),
        'Refusing to replace modified resource ' + entry.name,
      );
      present.add(entry.name);
    }
  }
  if (checkOnly) {
    for (const name of pins.keys()) assert.ok(present.has(name), 'Missing resource ' + name);
  }
  const missing = new Map();
  for (const p of profiles) {
    const text = render(p, sources.get(p.id).recipe);
    if (!present.has(p.resourceFilename)) missing.set(p.resourceFilename, text);
  }
  if (!present.has('manifest.json')) missing.set('manifest.json', manifest);
  if (missing.size) {
    mkdirSync(dir, { recursive: true });
    for (const [name, text] of missing) writeFileSync(join(dir, name), text, { flag: 'wx' });
  }
  return missing.size;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const flags = process.argv.slice(2);
  assert.ok(
    !flags.length || (flags.length === 1 && flags[0] === '--check'),
    'Expected optional --check',
  );
  const created = syncProduction(directory, flags.includes('--check'));
  process.stdout.write(
    '36 approved profiles verified. Created ' + created + ' files in ' + directory + '\n',
  );
}
