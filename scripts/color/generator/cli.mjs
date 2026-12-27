import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { URL } from 'node:url';
import process from 'node:process';
import { fixtures } from './fixtures.mjs';
import { generate } from './cube-writer.mjs';
import { compare } from './comparison.mjs';

const [command, ...args] = process.argv.slice(2);
const json = args.includes('--json');
const log = (line) => process.stdout.write(line + '\n');

function run() {
  const sizeArg = args.find((arg) => /^--size=(17|33|65)$/.test(arg));
  if (
    !['generate', 'compare'].includes(command) ||
    args.length !== Number(!!sizeArg) + Number(json)
  )
    throw new Error('Expected generate or compare with optional --size=17|33|65 and --json');
  const size = sizeArg ? Number(sizeArg.split('=')[1]) : 33;
  if (command === 'generate') {
    const folder = new URL('../../../dist/experimental-luts/' + size + '/', import.meta.url);
    mkdirSync(folder, { recursive: true });
    const files = fixtures.map((config) => {
      const { text, stats } = generate(config, size);
      const file = config.id + '.cube';
      writeFileSync(new URL(file, folder), text);
      if (!json)
        log(
          'Generated ' +
            file +
            ' (' +
            stats.compressed +
            ' compressed nodes, ' +
            stats.clamps +
            ' safety clamps)',
        );
      return { file, stats };
    });
    log(
      json
        ? JSON.stringify({ size, files })
        : 'Experimental output in dist/experimental-luts/' + size + '/',
    );
    return;
  }

  const { summary, profiles, methodology } = JSON.parse(
    readFileSync(new URL('../baseline.json', import.meta.url), 'utf8'),
  );
  const previous = {
    methodology,
    ...summary,
    highestInteriorPercent: Math.max(...Object.values(profiles).map((p) => p.interiorPercent)),
  };
  const results = fixtures.map((f) => compare(f, size));
  const errors = results
    .filter(
      ({ metrics: m, stats: s }) =>
        m.grayFalls || m.interiorHits || s.postClamp || s.clamps || Math.max(...m.longestFlat),
    )
    .map((r) => r.id + ' failed a range, clipping, gray or gradient check');
  if (json) log(JSON.stringify({ previous, results, errors }));
  else {
    log(
      'Production baseline ' +
        methodology +
        ' / ' +
        summary.profiles +
        ' looks, ' +
        summary.clipping +
        ' with interior hits, ' +
        summary.reversing +
        ' with axis reversals.',
    );
    log('Experimental ' + size + '³ / interpolation in 8-bit RGB codes');
    log(
      'Fixture           Clip %    Y falls   Max drop   Gray falls   Flat run    Mean     P95     Max    Pre / post excess',
    );
    for (const { id, metrics: m, worstReversal, interpolation: e, stats: s } of results) {
      log(
        [
          id.padEnd(17),
          m.interiorPercent.toFixed(2).padStart(6),
          String(m.reversals).padStart(10),
          (worstReversal?.drop ?? 0).toFixed(6).padStart(10),
          String(m.grayFalls).padStart(12),
          String(Math.max(...m.longestFlat)).padStart(10),
          ...[e.mean, e.p95, e.max].map((x) => x.toFixed(3).padStart(7)),
          '  ' + s.preClamp + ' / ' + s.postClamp,
        ].join(' '),
      );
    }
    log(
      'Review nonzero color-axis falls separately from gray falls. Fixtures are independent of production looks.',
    );
    for (const error of errors) log('ERROR: ' + error);
  }
  if (errors.length) process.exitCode = 1;
}

try {
  run();
} catch (error) {
  if (json) log(JSON.stringify({ errors: [error.message] }));
  else process.stderr.write('ERROR: ' + error.message + '\n');
  process.exitCode = 1;
}
