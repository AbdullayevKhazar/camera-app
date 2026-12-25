import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { access, week, products } from '../src/features/purchases/access.ts';
import { looks } from '../src/features/filters/looks.ts';
const start = '2026-01-01T00:00:00.000Z';
const end = Date.parse(start) + week;
const expired = new Date(end).toISOString();
test('complimentary access ends at day seven, missing server or rollback fails closed', () => {
  assert.equal(access(start, start, end - 1).days, 1);
  assert.equal(access(start, start, end).enabled, false);
  assert.equal(access(start, expired, Date.parse(start)).enabled, false);
  assert.equal(access(start, '', Date.parse(start)).enabled, false);
});
test('subscription expiration, lifetime and refunds', () => {
  assert.equal(
    access(start, expired, end, { isActive: true, expirationDate: expired }).enabled,
    false,
  );
  assert.equal(access(start, expired, end, { isActive: true, expirationDate: null }).paid, true);
  assert.equal(access(start, expired, end, { isActive: false, expirationDate: null }).paid, false);
  assert.equal(Object.keys(products).length, 3);
});
test('SDR catalogue contains unique complete bounded cubes in red-fastest order', () => {
  const dir = 'modules/frame/ios/Looks';
  assert.ok(looks.length >= 20);
  assert.equal(readdirSync(dir).length, looks.length);
  const fingerprints = new Set();
  for (const name of looks) {
    const [title, size, ...rows] = readFileSync(dir + '/' + name + '.cube', 'utf8')
      .trim()
      .split(/\r?\n/);
    assert.equal(title, 'TITLE "' + name + '"');
    assert.equal(size, 'LUT_3D_SIZE 33');
    assert.equal(rows.length, 33 ** 3);
    for (const row of rows)
      assert.match(row, /^(?:0\.\d{5}|1\.00000)(?: (?:0\.\d{5}|1\.00000)){2}$/);
    fingerprints.add([rows[32], rows[1056], rows[34848]].join());
    if (name === 'Chrome') assert.ok(Number(rows[32].split(' ')[0]) > 0.9);
  }
  assert.equal(fingerprints.size, looks.length);
});
