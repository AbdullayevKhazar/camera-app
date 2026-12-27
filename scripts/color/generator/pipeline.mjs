import { checkRGB, decodeSRGB, encodeSRGB } from '../color-space.mjs';
import { recipe, isIdentity } from './recipe.mjs';
import { linearToLab, toPolar } from './oklab.mjs';
import { gradeColor, splitTone } from './grading.mjs';
import { toneCurve } from './tone-curve.mjs';
import { mapGamut } from './gamut-compression.mjs';

// Compile validated immutable settings once per LUT. Each call returns its own diagnostics.
export function compile(config) {
  const options = recipe(config);
  const { tone, monochrome: m, split, gamut } = options;
  if (options.intensity === 0 || isIdentity(options))
    return (input) => ({
      rgb: [...checkRGB(input)],
      compressed: false,
      lightnessLoss: 0,
      preClamp: 0,
      postClamp: 0,
    });
  return (input) => {
    const linear = Array.from(checkRGB(input), decodeSRGB);
    let adjusted;
    if (m.enabled) {
      const [r, g, b] = linear;
      const y = (m.red * r + m.green * g + m.blue * b) / (m.red + m.green + m.blue);
      const gray = [toneCurve(Math.cbrt(y), tone), 0, 0];
      adjusted = m.toning ? splitTone(gray, split, 1) : gray;
    } else {
      const source = toPolar(linearToLab(linear));
      adjusted = gradeColor(source, toneCurve(source[0], tone), options);
    }
    const { linear: output, ...stats } = mapGamut(toPolar(adjusted), gamut.knee);
    // Bake the opaque dissolve into the encoded SDR table, after gamut mapping.
    const rgb = output.map(encodeSRGB);
    if (options.intensity !== 1)
      for (let i = 0; i < 3; i++) rgb[i] = input[i] + (rgb[i] - input[i]) * options.intensity;
    return { rgb, ...stats };
  };
}
