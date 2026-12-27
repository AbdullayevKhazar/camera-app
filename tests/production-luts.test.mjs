import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { collections, profiles, profileResource } from '../src/features/filters/catalog.ts';
import { looks } from '../src/features/filters/looks.ts';
import { reelOrder } from '../src/features/filters/reel.ts';
import { syncProduction, validateCatalog } from '../scripts/color/sync-production.mjs';

const ios = 'modules/frame/ios';
const dir = join(ios, 'Profiles');
const read = (path) => readFileSync(path, 'utf8');
const temporary = (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'frame-luts-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
};

test('six complete collections with unique stable IDs and fail-closed access', () => {
  assert.equal(collections.length, 6);
  assert.equal(new Set(collections.map((c) => c.id)).size, 6);
  assert.equal(profiles.length, 36);
  assert.equal(new Set(profiles.map((p) => p.id)).size, 36);
  assert.equal(profiles.filter((p) => p.access === 'premium').length, 30);
  for (const c of collections) {
    assert.equal(profiles.filter((p) => p.collectionId === c.id).length, 6);
    assert.equal(profiles.filter((p) => p.collectionId === c.id && p.access === 'free').length, 1);
  }
  for (const p of profiles) {
    assert.equal(
      profileResource(p.id, false),
      p.access === 'free' ? p.resourceFilename.slice(0, -5) : undefined,
    );
    assert.equal(profileResource(p.id, true) + '.cube', p.resourceFilename);
    assert.equal(profileResource(p.resourceFilename, true), undefined);
  }
  assert.equal(profileResource('unknown', true), undefined);
});

test('Original and all legacy selections retain their own identity', () => {
  assert.equal(looks.length, 22);
  const reel = reelOrder(looks);
  assert.equal(reel.length, 23);
  for (const value of ['', ...looks]) {
    assert.ok(reel.includes(value));
    assert.equal(profileResource(value, true), undefined);
  }
  for (const name of ['Cinema 35', 'Tokyo Night', 'Chrome', 'Noir', 'Golden Hour', 'Soft Portrait'])
    assert.ok(looks.includes(name));
  const frame = read(join(ios, 'FrameModule.swift'));
  assert.match(frame, /if name\.isEmpty && id\.isEmpty \{\s*self\.grade\.look = nil/);
  assert.match(
    frame,
    /self\.loader\.async[\s\S]*Grade\.load\(name\)[\s\S]*self\.selection == token/,
  );
  assert.match(read(join(ios, 'Thumbnail.swift')), /worker\.async[\s\S]*Grade\.load\(name\)/);
});

test('only the 58 case-exact binary counterparts of the approved source cubes ship', () => {
  const spec = read(join(ios, 'FrameEngineKit.podspec'));
  assert.match(spec, /s\.resources = 'LUTs\/\*\.lut33'/);
  assert.doesNotMatch(spec, /\.cube/);
  const grade = read(join(ios, 'Grade.swift'));
  assert.match(grade, /static let bundledExtension = "lut33"/);
  assert.match(
    grade,
    /Bundle\.main\.url\(forResource:name, withExtension:Cube\.bundledExtension\)/,
  );
  const files = readdirSync(dir);
  assert.deepEqual(
    files.sort(),
    ['manifest.json', ...profiles.map((p) => p.resourceFilename)].sort(),
  );
  const legacy = readdirSync(join(ios, 'Looks'));
  assert.deepEqual(
    readdirSync(join(ios, 'LUTs')).sort(),
    [...legacy, ...profiles.map((p) => p.resourceFilename)]
      .map((f) => f.replace(/\.cube$/, '.lut33'))
      .sort(),
  );
  const names = new Set(
    [...legacy, ...files.filter((f) => f.endsWith('.cube'))].map((f) => f.toLowerCase()),
  );
  assert.equal(names.size, 58);
  for (const p of profiles) {
    assert.match(p.resourceFilename, /^frame-[a-z0-9-]+-v1-[0-9a-f]{16}\.cube$/);
    const bytes = readFileSync(join(dir, p.resourceFilename));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), p.sha256, p.id);
    assert.ok(bytes.length < 32000000);
  }
});

test('reject missing, duplicate, incompatible, unsafe and accidentally unlocked entries', () => {
  assert.throws(() => validateCatalog(profiles.slice(1)), /36 approved/);
  const changed = (patch) => [{ ...profiles[0], ...patch }, ...profiles.slice(1)];
  for (const patch of [
    { id: profiles[1].id },
    { id: 'noir' },
    { id: 'file:///look.cube' },
    { id: 'unknown' },
    { resourceFilename: '../Looks/Noir.cube' },
    { dimension: 17 },
    { inputColorSpace: 'Log' },
    { collectionId: 'chrome' },
    { access: 'premium' },
    { access: 'unassigned' },
    { sha256: 'invalid' },
    { recipeVersion: 2 },
  ])
    assert.throws(() => validateCatalog(changed(patch)));
  assert.throws(() => validateCatalog([...profiles.slice(0, -1), profiles[0]]), /Duplicate/);
});

test('read-only checks reject missing resources and sync never replaces changed files', (t) => {
  const folder = temporary(t);
  assert.throws(() => syncProduction(folder, true), /Missing resource/);
  const target = join(folder, profiles[0].resourceFilename);
  writeFileSync(target, 'unapproved');
  assert.throws(() => syncProduction(folder), /modified resource/);
  assert.equal(read(target), 'unapproved');
  assert.equal(readdirSync(folder).length, 1);
});

test('fresh recipe-only build reproduces every production source byte including the manifest', (t) => {
  const folder = temporary(t);
  assert.equal(syncProduction(folder), 37);
  for (const name of readdirSync(dir))
    assert.ok(readFileSync(join(folder, name)).equals(readFileSync(join(dir, name))), name);
});
