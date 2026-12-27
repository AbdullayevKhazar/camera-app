import test from 'node:test';
import assert from 'node:assert/strict';
import { looks } from '../src/features/filters/looks.ts';
import { readFileSync } from 'node:fs';
import { reelOrder, reelIndex } from '../src/features/filters/reel.ts';

test('the camera, selector, paywall and native compatibility checks have no file picker dependency', () => {
  for (const file of [
    'package.json',
    'package-lock.json',
    'app.json',
    'src/features/camera/CameraScreen.tsx',
    'src/features/camera/frameCompatibility.ts',
    'src/features/filters/LookReel.tsx',
    'src/features/filters/LookCollections.tsx',
    'src/features/purchases/usePro.tsx',
  ]) {
    assert.doesNotMatch(
      readFileSync(file, 'utf8'),
      /expo-document-picker|ExpoDocumentPicker|getDocumentAsync|importLook|custom LUT|my LUTs|Import a cube/i,
      file,
    );
  }
});
test('the legacy reel contains exactly 22 looks and Original in the center', () => {
  const reel = reelOrder(looks);
  assert.equal(reel.indexOf(''), 11);
  assert.equal(new Set(reel).size, 23);
  assert.ok(looks.every((look) => reel.includes(look)));
  assert.equal(reel.length, 23);
});
test('swipe selects the nearest center and clamps both ends during bounce', () => {
  for (const count of [3, 7, 23, 59]) {
    for (let i = 0; i < count; i++) {
      assert.equal(reelIndex(i * 88, 88, count), i);
      assert.equal(reelIndex(i * 88 + 43.9, 88, count), i);
      assert.equal(reelIndex(i * 88 + 44, 88, count), Math.min(i + 1, count - 1));
    }
    assert.equal(reelIndex(-150, 88, count), 0);
    assert.equal(reelIndex(88 * count + 125, 88, count), count - 1);
  }
});
