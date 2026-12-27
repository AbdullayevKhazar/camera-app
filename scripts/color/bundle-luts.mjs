import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { URL, fileURLToPath, pathToFileURL } from 'node:url';
import { profiles } from '../../src/features/filters/catalog.ts';
import { looks } from '../../src/features/filters/looks.ts';
import { parseCube } from './cube-parser.mjs';
import { readBaseline } from './validation.mjs';

const ios = fileURLToPath(new URL('../../modules/frame/ios/', import.meta.url));
export const destination = join(ios, 'LUTs');
export const byteCount = 33 ** 3 * 4 * 4;

export function sources() {
  const legacy = readBaseline().profiles;
  const items = [
    ...looks.map((id) => ({
      source: join(ios, 'Looks', id + '.cube'),
      filename: id + '.lut33',
      sha256: legacy[id].sha256,
    })),
    ...profiles.map((p) => ({
      source: join(ios, 'Profiles', p.resourceFilename),
      filename: p.resourceFilename.replace(/\.cube$/, '.lut33'),
      sha256: p.sha256,
    })),
  ];
  assert.equal(looks.length, 22);
  assert.equal(profiles.length, 36);
  assert.equal(new Set(items.map((item) => item.filename.toLowerCase())).size, items.length);
  for (const { filename } of items) assert.match(filename, /^[A-Za-z0-9 -]+\.lut33$/);
  return items;
}

// .lut33 is exactly one opaque, red-fastest 33³ RGBA Float32 little-endian
// table. No header, alignment padding, transfer conversion or intensity blend.
export function encodeTable(text) {
  const { size, min, max, data } = parseCube(text);
  assert.equal(size, 33);
  assert.deepEqual([...min, ...max], [0, 0, 0, 1, 1, 1]);
  const bytes = Buffer.allocUnsafe(byteCount);
  let offset = 0;
  for (let i = 0; i < data.length; i += 3) {
    for (let c = 0; c < 3; c++) {
      const value = data[i + c];
      if (value < 0 || value > 1) throw new Error('Out-of-range SDR sample');
      offset = bytes.writeFloatLE(value, offset);
    }
    offset = bytes.writeFloatLE(1, offset);
  }
  assert.equal(offset, byteCount);
  return bytes;
}

export function bundleLUTs(dir = destination, checkOnly = false) {
  const items = sources();
  const expected = new Set(items.map((item) => item.filename));
  const present = new Set();
  if (existsSync(dir)) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      assert.ok(
        entry.isFile() && expected.has(entry.name),
        'Unexpected LUT resource ' + entry.name,
      );
      present.add(entry.name);
    }
  }
  const changes = [];
  for (const { source, filename, sha256 } of items) {
    const text = readFileSync(source, 'utf8').replaceAll('\r\n', '\n');
    assert.equal(createHash('sha256').update(text).digest('hex'), sha256, source);
    const bytes = encodeTable(text);
    const path = join(dir, filename);
    if (present.has(filename) && bytes.equals(readFileSync(path))) continue;
    assert.ok(!checkOnly, 'Missing or stale binary LUT ' + filename);
    changes.push({ path, bytes });
  }
  // Validate every source pin before writing any derived output.
  if (changes.length) mkdirSync(dir, { recursive: true });
  for (const { path, bytes } of changes) writeFileSync(path, bytes);
  return changes.length;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const flags = process.argv.slice(2);
  assert.ok(
    !flags.length || (flags.length === 1 && flags[0] === '--check'),
    'Expected optional --check',
  );
  const count = bundleLUTs(destination, flags.includes('--check'));
  process.stdout.write(
    '58 source pins verified. Updated ' + count + ' binary LUTs in ' + destination + '\n',
  );
}
