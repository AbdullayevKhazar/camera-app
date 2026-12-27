import { checkRGB } from '../color-space.mjs';
import { recipe } from './recipe.mjs';
import { compile } from './pipeline.mjs';

export function generate(config, size = 33) {
  if (![17, 33, 65].includes(size)) throw new RangeError('Expected 17, 33 or 65');
  const options = recipe(config);
  const evaluate = compile(options);
  const lines = [
    '# Experimental ' + options.id + ' v' + options.version + ' | encoded SDR sRGB',
    'TITLE "' + options.name + '"',
    'LUT_3D_SIZE ' + size,
    'DOMAIN_MIN 0 0 0',
    'DOMAIN_MAX 1 1 1',
  ];
  const stats = { compressed: 0, clamps: 0, preClamp: 0, postClamp: 0, maxLightnessLoss: 0 };
  const steps = size - 1;
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        const point = evaluate([r / steps, g / steps, b / steps]);
        if (point.compressed) stats.compressed++;
        stats.maxLightnessLoss = Math.max(stats.maxLightnessLoss, point.lightnessLoss);
        if (point.preClamp > 0) stats.clamps++;
        stats.preClamp = Math.max(stats.preClamp, point.preClamp);
        stats.postClamp = Math.max(stats.postClamp, point.postClamp);
        lines.push(
          checkRGB(point.rgb)
            .map((x) => x.toFixed(9))
            .join(' '),
        );
      }
  return { text: lines.join('\n') + '\n', stats };
}
