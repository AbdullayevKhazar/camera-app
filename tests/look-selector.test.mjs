import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { dialUpdates } from '../src/components/controls/dialUpdates.ts';
import { createCameraValues } from '../src/features/camera/cameraValues.ts';
import {
  cameraLooks,
  canCaptureLook,
  collections,
  profiles,
} from '../src/features/filters/catalog.ts';
import { looks } from '../src/features/filters/looks.ts';
import { createFavorites } from '../src/features/filters/favorites.ts';
import { groupItems, groupSelection, reelIndex, reelOrder } from '../src/features/filters/reel.ts';

const library = cameraLooks(looks);
const all = reelOrder(looks, library.profileIds);
const items = (group, ids = []) => groupItems(group, all, looks, profiles, ids);
const source = (name) => readFileSync('src/features/' + name + '.tsx', 'utf8');

test('collection browsing covers 58 looks exactly once, with Original in every group', () => {
  const found = [];
  for (const { id } of [...collections, { id: 'legacy' }]) {
    const row = items(id);
    assert.equal(row.length, id === 'legacy' ? 23 : 7);
    assert.equal(row[Math.floor(row.length / 2)], '');
    for (const name of row.filter(Boolean)) {
      found.push(name);
      assert.ok(library.resolve(name));
      if (id !== 'legacy') assert.equal(profiles.find((p) => p.id === name).collectionId, id);
    }
  }
  assert.deepEqual(found.sort(), items('all').filter(Boolean).sort());
  assert.equal(new Set(found).size, 58);
  assert.deepEqual(items('favorites'), ['']);
  for (const width of [280, 358, 440, 528]) {
    const padding = (width - 84) / 2;
    for (const [i] of all.entries()) {
      const centered = padding + i * 84 + 42 - width / 2;
      assert.equal(reelIndex(centered, 84, all.length), i);
    }
  }
});

test('group changes preserve applied IDs, supersede pending loads and handle empty favorites', () => {
  const cinema = items('cinema');
  assert.equal(groupSelection(cinema, 'cinema-gold', false), undefined);
  assert.equal(groupSelection(cinema, 'cinema-gold', true), 'cinema-gold');
  assert.equal(groupSelection(cinema, '', true), '');
  assert.equal(groupSelection(cinema, 'Noir', false), 'cinema-35');
  assert.equal(groupSelection(items('favorites'), 'Cinema 35', false), '');
});

test('favorites survive reopening, keep identity and never change capture access', async () => {
  let saved = ['Cinema 35', 'cinema-35', 'Cinema 35', 'file:///private.cube', 'removed', ''];
  const open = () =>
    createFavorites(
      all,
      async () => saved,
      async (value) => {
        saved = value;
      },
      assert.fail,
    );
  const store = open();
  const unsubscribe = store.subscribe(() => {});
  await Promise.resolve();
  assert.deepEqual(store.read(), ['Cinema 35', 'cinema-35']);
  store.toggle('file:///private.cube');
  store.toggle('');
  store.toggle('cinema-teal');
  unsubscribe();
  await Promise.resolve();
  const fresh = open();
  const close = fresh.subscribe(() => {});
  await Promise.resolve();
  const row = items('favorites', fresh.read());
  assert.deepEqual(row, ['cinema-teal', '', 'Cinema 35', 'cinema-35']);
  assert.equal(canCaptureLook(library.resolve(row[0]), 0, 10), false);
  assert.equal(canCaptureLook(library.resolve(row[0]), 100, 10), true);
  close();
});

test('rapid toggles coalesce behind a single write and failed persistence restores the last good list', async () => {
  const writes = [],
    failures = [];
  let finish;
  const store = createFavorites(
    all,
    async () => [],
    (ids) => {
      writes.push(ids);
      return new Promise((resolve, reject) => {
        finish = { resolve, reject };
      });
    },
    (op) => failures.push(op),
  );
  const close = store.subscribe(() => {});
  await Promise.resolve();
  store.toggle('Noir');
  store.toggle('cinema-teal');
  store.toggle('Noir');
  assert.deepEqual(writes, [['Noir']]);
  close();
  const reopened = store.subscribe(() => {});
  finish.resolve();
  await Promise.resolve();
  assert.deepEqual(writes, [['Noir'], ['cinema-teal']]);
  finish.reject(new Error('storage full'));
  await Promise.resolve();
  assert.deepEqual(store.read(), ['Noir']);
  assert.deepEqual(failures, ['write']);
  reopened();
});

test('an unreadable favorites file cannot be overwritten by a premature tap', async () => {
  const errors = [];
  const store = createFavorites(
    all,
    async () => {
      throw Error();
    },
    assert.fail,
    (op) => errors.push(op),
  );
  const close = store.subscribe(() => {});
  store.toggle('Noir');
  await Promise.resolve();
  store.toggle('Chrome');
  assert.equal(store.read(), undefined);
  assert.deepEqual(errors, ['read']);
  close();
});

test('slider handlers coalesce drags, flush release, accept accessibility steps and respect disabled state', () => {
  const js = ts.transpileModule(source('filters/LookIntensity'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const element = (type, props) => ({ type, props });
  const identity = (v) => v;
  let cleanup;
  const modules = {
    'react/jsx-runtime': { jsx: element, jsxs: element },
    react: {
      memo: identity,
      useRef: (current) => ({ current }),
      useLayoutEffect: (f) => {
        cleanup = f();
      },
      useSyncExternalStore: (_, read) => read(),
    },
    'react-native': { StyleSheet: { create: identity } },
    '@expo/ui/swift-ui/modifiers': {
      frame: identity,
      tint: identity,
      accessibilityLabel: identity,
      disabled: identity,
    },
    '@/components/controls/dialUpdates': { dialUpdates },
    '@/theme': { sizes: { minimumTarget: 44 }, colors: { control: {}, text: {} }, typography: {} },
  };
  const api = {};
  new Function('exports', 'require', js)(api, (key) => modules[key] ?? {});
  const values = createCameraValues();
  const changes = [];
  values.subscribe(() => changes.push(values.mix()));
  const slider = (disabled) =>
    api.LookIntensity({ values, disabled }).props.children[0].props.children.props;
  const control = slider(false);
  assert.deepEqual([control.min, control.max, control.value], [0, 100, 100]);
  control.onEditingChanged(true);
  for (const v of [95, 70, 30, 0]) control.onValueChange(v);
  control.onEditingChanged(false);
  assert.deepEqual(changes, [0.95, 0]);
  control.onValueChange(12);
  assert.equal(values.mix(), 0.12);
  control.onEditingChanged(true);
  control.onValueChange(40);
  control.onValueChange(53);
  cleanup();
  slider(true).onValueChange(82);
  assert.equal(values.mix(), 0.53);
});

test('source inspection: only visible cells mount thumbnail views, comparison keeps the preview mounted', () => {
  const strip = source('filters/LookReel');
  assert.match(strip, /<FlatList[\s\S]*maxToRenderPerBatch=\{4\}[\s\S]*windowSize=\{3\}/);
  assert.match(
    strip,
    /onViewableItemsChanged=\{viewable\}[\s\S]*live=\{visible\.includes\(item\)\}/,
  );
  assert.match(strip, /live && \(\s*<Thumbnail/);
  assert.doesNotMatch(strip, /\.addListener\(|onScroll=|setInterval\(/);
  const screen = source('camera/CameraScreen');
  assert.match(screen, /<CameraPreview\s+key=\{revision\}/);
  assert.match(
    screen,
    /onPressIn=\{\(\) => change\(true\)\}[\s\S]*onPressOut=\{\(\) => change\(false\)\}/,
  );
  assert.match(screen, /haptics\.selection\(\);\s*const result = await requests\.select/);
});
