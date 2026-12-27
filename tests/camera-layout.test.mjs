import assert from 'node:assert/strict';
import test from 'node:test';
import { cameraLayoutMetrics } from '../src/features/camera/cameraLayoutMetrics.ts';

const metrics = { minimumTarget: 44, button: { shutter: 80 }, screenHorizontalPadding: 16 };
const travel = 12;

for (const [width, height, top, bottom, left, right, compact] of [
  [320, 568, 20, 0, 0, 0, false],
  [375, 667, 20, 0, 0, 0, false],
  [393, 852, 59, 34, 0, 0, false],
  [440, 956, 62, 34, 0, 0, false],
  [568, 320, 0, 0, 0, 0, true],
  [667, 375, 0, 0, 0, 0, true],
  [812, 375, 0, 21, 44, 44, true],
  [852, 393, 0, 21, 59, 0, true],
  [956, 440, 0, 21, 62, 62, true],
  [768, 1024, 24, 20, 0, 0, false],
  [1366, 1024, 24, 20, 0, 0, false],
]) {
  test('camera safe areas and control separation at ' + width + 'x' + height, () => {
    const insets = { top, bottom, left, right };
    const measure = (scale) => cameraLayoutMetrics(width, height, insets, scale, metrics, travel);
    const base = measure(1);
    for (const scale of [0.85, 1, 1.4, 2, 3.1]) {
      const layout = measure(scale);
      const {
        edge,
        margin,
        gap,
        rowWidth,
        modeHeight,
        selectorWidth,
        bottomHeight,
        panelSpace,
        previewBottom,
      } = layout;
      const safeWidth = width - 2 * (edge + margin);
      assert.equal(layout.compact, compact);
      // The top bar uses 16 pt even where the bottom row needs tighter margins.
      const topInset = edge + metrics.screenHorizontalPadding;
      const wing = compact ? 2 * metrics.minimumTarget + 8 : metrics.minimumTarget;
      const centerWidth = width - 2 * (topInset + wing + 6);
      assert.ok(centerWidth >= 3 * metrics.minimumTarget, 'room for a fixed recording capsule');
      assert.equal(topInset + wing + 6 + centerWidth / 2, width / 2);
      assert.ok(
        top + gap + metrics.minimumTarget + gap + panelSpace + travel <=
          height - bottom - gap - bottomHeight,
      );
      assert.ok(edge >= left && edge >= right);
      assert.equal(edge + margin + (safeWidth - rowWidth) / 2 + rowWidth / 2, width / 2);
      assert.ok(rowWidth >= 80 + 2 * 44 && rowWidth <= safeWidth);
      assert.equal(previewBottom, base.previewBottom);
      assert.ok(previewBottom >= bottom && height - previewBottom - top > 0);
      assert.ok(selectorWidth >= 2 * 44 && modeHeight >= 44);
      if (compact) {
        assert.ok(2 * (selectorWidth + gap) + rowWidth <= safeWidth);
        assert.ok(bottomHeight >= Math.max(80, modeHeight));
      } else {
        assert.ok(2 * 44 + 2 * 4 + 3 * 44 <= safeWidth);
        assert.ok(bottomHeight >= 44 + modeHeight + 80 + 2 * gap);
      }
      assert.ok(panelSpace >= 130);
      const panelEnd = top + gap + 44 + gap + panelSpace + travel;
      assert.ok(panelEnd <= height - bottom - gap - bottomHeight);
    }
  });
}
