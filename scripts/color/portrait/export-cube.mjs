import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { URL } from 'node:url';
import process from 'node:process';
import { recipe } from '../generator/recipe.mjs';
import { generate } from '../generator/cube-writer.mjs';

const [file] = process.argv.slice(2);
if (!file) throw new Error('Pass the exported studio JSON file as the argument');
const config = recipe(JSON.parse(readFileSync(file, 'utf8')));
if (!['portrait', 'cinema', 'golden-hour', 'chrome', 'tokyo-night', 'noir'].includes(config.family))
  throw new Error('Expected a studio recipe');
const collection = config.family === 'portrait' ? 'soft-portrait' : config.family;
const folder = new URL('../../../dist/calibration/' + collection + '/adjusted/', import.meta.url);
const output = new URL(config.id + '.cube', folder);
const { text } = generate(config, 33);
mkdirSync(folder, { recursive: true });
writeFileSync(output, text);
process.stdout.write(output.href + '\n');
