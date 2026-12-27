import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { URL } from 'node:url';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { inlineEngine } from './bundle.mjs';
import { createReview } from './review.mjs';
import { analyzePortraits } from './analysis.mjs';
import { analyzeChrome } from '../chrome/analysis.mjs';
import { analyzeCinema } from '../cinema/analysis.mjs';
import { analyzeTokyoNight } from '../tokyo-night/analysis.mjs';
import { analyzeNoir, compareCatalogue } from '../noir/analysis.mjs';
import { analyzeGoldenHour, compareWarm } from '../golden-hour/analysis.mjs';
import { parseCube } from '../cube-parser.mjs';
import { fixtures } from '../generator/fixtures.mjs';
import { generate } from '../generator/cube-writer.mjs';

const folder = new URL('../../../dist/calibration/soft-portrait/', import.meta.url);
const goldenFolder = new URL('../golden-hour/', folder);
const chromeFolder = new URL('../chrome/', folder);
const cinemaFolder = new URL('../cinema/', folder);
const nightFolder = new URL('../tokyo-night/', folder);
const noirFolder = new URL('../noir/', folder);
const { profiles: cinema, comparisons: cinemaPairs } = analyzeCinema();
const { profiles: chrome, comparisons: chromePairs } = analyzeChrome();
const portraits = analyzePortraits();
const golden = analyzeGoldenHour();
const references = fixtures
  .filter((f) => ['warm-highlights', 'cinematic'].includes(f.id))
  .map((f) => ({ id: '05.3 ' + f.name, cube: parseCube(generate(f).text) }));
// Retain the legacy reference key so existing Golden Hour pairs remain comparable.
const comparisons = compareWarm(golden, [
  { id: cinema[0].report.name, cube: cinema[0].cube },
  ...portraits,
  ...references,
  cinema.find((p) => p.id === 'cinema-gold'),
]);
// Every collection command builds this same complete registry, even on a clean checkout.
const registry = {
  'Soft Portrait': portraits,
  'Golden Hour': golden,
  Chrome: chrome,
  Cinema: cinema,
};
const { profiles: night, comparisons: nightPairs } = analyzeTokyoNight(
  Object.values(registry)
    .flat()
    .filter((p) => p.text),
);
registry['Tokyo Night'] = night;
const noir = analyzeNoir();
registry.Noir = noir;
const profiles = Object.values(registry).flat();
const { comparisons: noirPairs, redundancy } = compareCatalogue(profiles);
const groups = Object.entries(registry).flatMap(([name, entries]) => entries.map(() => name));
const reports = profiles.map((p) => p.report);
// Keep production and the historical fixture as immutable references.
const recipes = profiles.map((p) => (p.text ? p.recipe : null));
const data = profiles.map(({ cube }) => Buffer.from(cube.data.buffer).toString('base64'));
// Inline the Phase 05.2 sampler and the exact parsed doubles for file:// use.
// Neither the worker nor the report fetches sibling resources.
const html = readFileSync(new URL('./report.html', import.meta.url), 'utf8')
  .replace('/*ENGINE*/', () => inlineEngine())
  .replace('/*REVIEW*/', () => createReview.toString())
  .replace(/\/\*DATA\*\/\s*\{\}/, () =>
    JSON.stringify({
      reports,
      data,
      recipes,
      comparisons,
      chromePairs,
      cinemaPairs,
      nightPairs,
      noirPairs,
      redundancy,
      groups,
    }).replaceAll('<', '\\u003c'),
  );
const folders = {
  portrait: folder,
  'golden-hour': goldenFolder,
  chrome: chromeFolder,
  cinema: cinemaFolder,
  'tokyo-night': nightFolder,
  noir: noirFolder,
};
if (!process.argv.includes('--studio-only')) {
  for (const path of Object.values(folders)) mkdirSync(path, { recursive: true });
  for (const { id, text, recipe } of profiles) {
    if (!text) continue;
    const file = new URL(id + '.cube', folders[recipe.family]);
    if (recipe.family !== 'noir' && existsSync(file)) {
      if (readFileSync(file, 'utf8') !== text) throw new Error('Refusing to replace ' + file.href);
      continue;
    }
    writeFileSync(file, text);
  }
  for (const [path, entries, pairs, summary] of [
    [chromeFolder, chrome, chromePairs],
    [cinemaFolder, cinema, cinemaPairs],
    [nightFolder, night, nightPairs],
    [noirFolder, noir, noirPairs, redundancy],
    [goldenFolder, golden, comparisons],
  ]) {
    writeFileSync(
      new URL('measurements.json', path),
      JSON.stringify(
        { profiles: entries.map((p) => p.report), comparisons: pairs, redundancy: summary },
        null,
        2,
      ) + '\n',
    );
  }
  writeFileSync(
    new URL('measurements.json', folder),
    JSON.stringify(
      portraits.map((p) => p.report),
      null,
      2,
    ) + '\n',
  );
}
writeFileSync(new URL('index.html', folder), html);
process.stdout.write('Built ' + folder.href + 'index.html\n');
for (const r of reports)
  process.stdout.write(
    r.name +
      ' | interior hits ' +
      r.metrics.interiorHits +
      ' | axis falls ' +
      r.metrics.reversals +
      (r.monochrome
        ? ' | max RGB spread ' + (255 * r.monochrome.maxSpread).toFixed(3) + ' codes'
        : ' | mean skin hue shift ' + r.meanHue.toFixed(3) + ' degrees') +
      ' | p95 ' +
      r.interpolation.p95.toFixed(3) +
      ' codes\n',
  );
