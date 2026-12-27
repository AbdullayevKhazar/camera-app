import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  bundleLUTs,
  byteCount,
  destination,
  encodeTable,
  sources,
} from '../scripts/color/bundle-luts.mjs';

test('all 58 binary LUTs match every source Float32 bit, row order and opaque alpha', () => {
  // Independent of the generator's parser and encoder. Object.is includes signed zero.
  let samples = 0;
  for (const { source, filename } of sources()) {
    const bytes = readFileSync(join(destination, filename));
    assert.equal(bytes.length, 33 ** 3 * 16);
    let offset = 0;
    for (const line of readFileSync(source, 'utf8').split(/\r?\n/)) {
      if (!/^[0-9+-]/.test(line)) continue;
      const channels = line.split(' ');
      assert.equal(channels.length, 3);
      for (const channel of channels) {
        if (!Object.is(bytes.readFloatLE(offset), Math.fround(Number(channel)))) {
          assert.fail(filename + ' differs at byte ' + offset);
        }
        samples++;
        offset += 4;
      }
      assert.equal(bytes.readUInt32LE(offset), 0x3f800000);
      offset += 4;
    }
    assert.equal(offset, byteCount);
  }
  assert.equal(samples, 58 * 33 ** 3 * 3);
});

test('regeneration is byte-exact and check mode rejects missing, stale or extra files without writing', (t) => {
  assert.equal(bundleLUTs(destination, true), 0);
  const dir = mkdtempSync(join(tmpdir(), 'frame-binary-'));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  assert.throws(() => bundleLUTs(dir, true), /Missing or stale/);
  const path = join(dir, sources()[0].filename);
  writeFileSync(path, 'truncated');
  assert.throws(() => bundleLUTs(dir, true), /Missing or stale/);
  assert.equal(readFileSync(path, 'utf8'), 'truncated');
  writeFileSync(join(dir, 'obsolete.lut33'), '');
  assert.throws(() => bundleLUTs(dir), /Unexpected LUT/);
  assert.throws(() => encodeTable('LUT_3D_SIZE 2\n' + '0 0 0\n'.repeat(8)));
  const text = readFileSync(sources()[0].source, 'utf8');
  assert.throws(() => encodeTable(text.replace(/^[0-9.]+ /m, '1.1 ')), /Out-of-range/);
  assert.throws(() => encodeTable('DOMAIN_MIN -1 -1 -1\n' + text));
});

test('source inspection: mapped binary resources only and bounded shared loading', () => {
  const source = readFileSync('modules/frame/ios/Grade.swift', 'utf8');
  assert.match(source, /NSData\(contentsOf:url, options:\.mappedIfSafe\)/);
  assert.match(source, /guard data.length == size\*size\*size\*4\*MemoryLayout<Float>.stride/);
  assert.match(source, /guard Cube\.validStem\(name\),\s*let url = Bundle\.main\.url/);
  assert.match(source, /guard url\.pathExtension == Self\.bundledExtension/);
  assert.doesNotMatch(source, /URL\(string:|String\(contentsOf:|LUT_3D_SIZE|DOMAIN_MIN|isFileURL/);
  assert.match(source, /private let budget = 16\*1024\*1024/);
  assert.match(
    source,
    /pending\[key\] \?\? Pending\(\)[\s\S]*state\.unlock\(\)[\s\S]*load\.lock\.withLock[\s\S]*if let result = load\.result[\s\S]*try read\(\)/,
  );
  assert.match(source, /while cost \+ cube\.cost > budget[\s\S]*cost -= oldest\.value\.cube\.cost/);
  assert.match(source, /try cache\.load\(name\) \{[\s\S]*Bundle\.main\.url/);
});
