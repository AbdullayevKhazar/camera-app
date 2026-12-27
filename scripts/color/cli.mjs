import { writeFileSync } from 'node:fs';
import process from 'node:process';
import { audit, baselineUrl, compareBaseline, readBaseline } from './validation.mjs';

const [command, ...flags] = process.argv.slice(2);
const json = flags.includes('--json');
const write = flags.includes('--write-baseline');
const log = (line) => process.stdout.write(line + '\n');

try {
  if (
    !['audit', 'validate'].includes(command) ||
    flags.length > 1 ||
    (flags.length && !json && !write) ||
    (write && command !== 'audit')
  )
    throw new Error('Usage: audit [--json | --write-baseline] or validate [--json]');
  const report = audit();
  const { summary, profiles } = report.baseline;
  const errors = command === 'validate' ? compareBaseline(report.baseline, readBaseline()) : [];
  const warnings = [];
  if (summary.clipping || summary.reversing || summary.grayFalls)
    warnings.push(
      summary.clipping +
        ' profiles with interior limits, ' +
        summary.reversing +
        ' with luminance reversals, ' +
        summary.grayFalls +
        ' with grayscale falls.',
    );
  if (json) log(JSON.stringify({ ...report, warnings, errors }));
  else {
    log(
      'Encoded SDR sRGB / ' + report.baseline.methodology + ' / ' + summary.profiles + ' profiles',
    );
    log('Profile          Clip %    Y falls   Levels   Chroma   Max flat   Nearest (RMS)');
    for (const [id, p] of Object.entries(profiles)) {
      log(
        [
          id.padEnd(15),
          p.interiorPercent.toFixed(2).padStart(7),
          String(p.reversals).padStart(10),
          String(p.grayLevels).padStart(8),
          p.chartChroma.toFixed(2).padStart(8),
          String(Math.max(...p.longestFlat)).padStart(10),
          '  ' + p.nearest.id + ' (' + p.nearest.rms.toFixed(2) + ')',
        ].join(' '),
      );
    }
    for (const warning of warnings) log('WARNING: ' + warning);
    for (const error of errors) log('ERROR: ' + error);
    if (command === 'validate' && !errors.length)
      log('PASS: reviewed baseline matches, including known defects.');
    if (write) {
      const { format, resolveConfig } = await import('prettier');
      const formatted = await format(JSON.stringify(report.baseline), {
        ...(await resolveConfig(baselineUrl)),
        parser: 'json',
      });
      writeFileSync(baselineUrl, formatted);
      log('Wrote scripts/color/baseline.json. Review the diff before accepting changes.');
    }
  }
  if (errors.length) process.exitCode = 1;
} catch (error) {
  if (json) log(JSON.stringify({ errors: [error.message] }));
  else process.stderr.write('ERROR: ' + error.message + '\n');
  process.exitCode = 1;
}
