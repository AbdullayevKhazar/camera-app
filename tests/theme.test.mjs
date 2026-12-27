import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { URL } from 'node:url';
import { shutterGeometry } from '../src/components/controls/shutterState.ts';

// Metro resolves extensionless imports. Limit the equivalent Node rule to the theme.
const directory = new URL('../src/theme/', import.meta.url).href;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(directory) && /^\.\/\w+$/.test(specifier)) {
      return next(specifier + '.ts', context);
    }
    return next(specifier, context);
  },
});
const theme = await import('../src/theme/index.ts');
hooks.deregister();
test('shutter transform preserves fixed ring, disc and effective stop radius', () => {
  const { shutter } = theme;
  const { scale, circleRadius, squareRadius } = shutterGeometry(shutter);
  assert.equal(shutter.diameter, 80);
  assert.equal(shutter.stroke, 3);
  assert.equal(shutter.disc, 66);
  assert.equal(circleRadius, 33);
  assert.equal(shutter.disc * scale, 34);
  assert.equal(squareRadius * scale, 8);
  assert.equal(shutter.pressScale, 0.92);
  assert.equal(shutter.colorDuration, 220);
  assert.equal(shutter.white, '#FFFFFF');
  assert.equal(shutter.red, '#FF453A');
});
test('motion durations and springs remain restrained and immutable', () => {
  const { duration, spring, press, panel } = theme.motion;
  assert.deepEqual(Object.values(duration), [80, 120, 180, 240, 280, 350]);
  assert.deepEqual(press, { down: 0.96, rest: 1 });
  assert.deepEqual(panel, { enterOffset: 12, exitOffset: 8, exitDuration: 220 });
  for (const config of Object.values(spring)) {
    const ratio = config.damping / (2 * Math.sqrt(config.mass * config.stiffness));
    assert.ok(ratio > 0.9 && ratio < 1.1);
    assert.equal(config.overshootClamping, true);
    assert.ok(Object.isFrozen(config));
  }
});
const { colors, glass, palette, radius, sizes, spacing, textScaling, typography } = theme;

test('the theme exposes immutable tokens and the requested geometry', () => {
  function checkFrozen(token) {
    assert.ok(Object.isFrozen(token));
    for (const value of Object.values(token)) {
      if (typeof value === 'object') checkFrozen(value);
    }
  }
  for (const group of Object.values(theme)) checkFrozen(group);
  assert.deepEqual(palette, {
    pureBlack: '#000000',
    carbon: '#111113',
    graphite: '#1C1C1E',
    primaryWhite: '#FFFFFF',
    secondarySilver: '#A1A1A6',
    activeYellow: '#FFD60A',
    recordingRed: '#FF453A',
    successGreen: '#30D158',
  });
  assert.deepEqual(Object.values(spacing), [2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64]);
  assert.deepEqual(Object.keys(radius), ['6', '8', '12', '16', '20', '24', '32', 'pill']);
  assert.deepEqual(sizes.button, { small: 36, standard: 44, large: 52, shutter: 80 });
  assert.deepEqual(sizes.icon, { small: 16, standard: 22, large: 26 });
  assert.equal(sizes.capsuleHeight, 44);
  assert.equal(sizes.minimumTarget, 44);
  assert.equal(sizes.screenHorizontalPadding, 16);
});

test('system text scales by role and camera values and timers use tabular digits', () => {
  const roles = {
    screenTitle: [22, '600'],
    sectionTitle: [17, '600'],
    body: [15, '400'],
    control: [13, '500'],
    cameraValue: [13, '600'],
    metadata: [11, '500'],
    recordingTimer: [17, '600'],
  };
  for (const [role, spec] of Object.entries(roles)) {
    const style = typography[role];
    assert.deepEqual([style.fontSize, style.fontWeight], spec);
    assert.equal(style.fontFamily, undefined);
    assert.equal(textScaling[role].allowFontScaling, true);
    assert.ok(textScaling[role].dynamicTypeRamp);
  }
  assert.deepEqual(typography.cameraValue.fontVariant, ['tabular-nums']);
  assert.deepEqual(typography.recordingTimer.fontVariant, ['tabular-nums']);
});

function composite(hex, background = [0, 0, 0]) {
  const [r, g, b, a = 255] = hex
    .slice(1)
    .match(/../g)
    .map((byte) => parseInt(byte, 16));
  return [r, g, b].map((value, i) => (value * a + background[i] * (255 - a)) / 255);
}

function luminance(rgb) {
  const [r, g, b] = rgb.map((channel) => {
    const v = channel / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(foreground, background) {
  const a = luminance(composite(foreground, background));
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test('overlay text and indicators stay distinct over white and black sRGB previews', () => {
  for (const preview of [palette.pureBlack, palette.primaryWhite]) {
    const backing = composite(colors.overlay.scrim, composite(preview));
    for (const text of [colors.overlay.primary, colors.overlay.secondary, colors.control.active]) {
      assert.ok(contrast(text, backing) >= 4.5, text);
    }
    const recording = composite(colors.recording.background, composite(preview));
    assert.ok(contrast(colors.recording.timer, recording) >= 4.5);
    assert.ok(contrast(colors.recording.active, recording) >= 3);
    assert.ok(contrast(colors.recording.idle, recording) >= 3);
    assert.ok(contrast(colors.control.disabled, backing) >= 3);
    assert.ok(
      Math.max(
        contrast(colors.focus.ring, composite(preview)),
        contrast(colors.focus.outline, composite(preview)),
      ) >= 3,
    );
  }
  assert.ok(contrast(colors.control.onActive, composite(colors.control.active)) >= 4.5);
});

test('each glass role has a single native material and readable fallback fills', () => {
  assert.deepEqual(Object.keys(glass).sort(), [
    'circularControl',
    'floatingCapsule',
    'panel',
    'selectedControl',
    'toolbar',
  ]);
  assert.equal(glass.circularControl.shape.width, sizes.minimumTarget);
  assert.equal(glass.floatingCapsule.shape.minHeight, sizes.capsuleHeight);
  assert.equal(glass.selectedControl.foreground, colors.control.active);
  for (const variant of Object.values(glass)) {
    assert.equal(variant.native.glassEffectStyle, 'regular');
    assert.match(variant.fallback.opaque.backgroundColor, /^#[0-9A-F]{6}$/);
    for (const { backgroundColor } of Object.values(variant.fallback)) {
      const fill = composite(backgroundColor, composite(palette.primaryWhite));
      assert.ok(contrast(variant.foreground, fill) >= 4.5);
    }
  }
});
