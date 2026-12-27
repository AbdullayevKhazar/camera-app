import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { deflateRawSync } from 'node:zlib';
import { byteCount, destination, encodeTable, sources } from './bundle-luts.mjs';

// Portable host comparison. Each load reads a file and returns a CI-ready
// buffer. No application cache, Swift, memory mapping or GPU work is simulated.
const files = sources().map(({ source, filename }) => ({
  source,
  binary: join(destination, filename),
}));
const loaders = {
  text: ({ source }) => encodeTable(readFileSync(source, 'utf8')),
  binary: ({ binary }) => readFileSync(binary),
};
function storage(key) {
  let raw = 0;
  let deflate = 0;
  for (const file of files) {
    const bytes = readFileSync(file[key]);
    raw += bytes.length;
    deflate += deflateRawSync(bytes, { level: 6 }).length;
  }
  return { raw, deflate };
}

const bytes = { text: storage('source'), binary: storage('binary') };
// Warm both paths and ensure the comparison is using the same tables.
for (const file of files) assert.ok(loaders.text(file).equals(loaders.binary(file)));
const passes = 5;
const times = { text: [], binary: [] };
const totals = { text: [], binary: [] };
for (let i = 0; i < passes; i++) {
  for (const key of i % 2 ? ['binary', 'text'] : ['text', 'binary']) {
    const load = loaders[key];
    const start = performance.now();
    for (const file of files) {
      const before = performance.now();
      const table = load(file);
      assert.equal(table.length, byteCount);
      times[key].push(performance.now() - before);
    }
    totals[key].push(performance.now() - start);
  }
}

function percentile(samples, p) {
  const sorted = [...samples].sort((a, b) => a - b);
  return Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(3));
}
function milliseconds(key) {
  return {
    medianLoad: percentile(times[key], 0.5),
    p95Load: percentile(times[key], 0.95),
    medianFullPass: percentile(totals[key], 0.5),
  };
}
const host = [process.platform, process.arch, process.version].join(' ');
const report = {
  host,
  profiles: files.length,
  passes,
  bytes,
  warmFilesystemMs: { text: milliseconds('text'), binary: milliseconds('binary') },
};
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
