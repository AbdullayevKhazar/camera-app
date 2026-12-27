import { parseCube } from '../cube-parser.mjs';
import { sampleCube } from '../cube-sampler.mjs';
import { generate } from '../generator/cube-writer.mjs';

// The final browser path uses the same 9-decimal serialized nodes as a JSON export.
// A smaller transient lattice is only used while the user moves a slider.
export function previewCube(config, draft = false) {
  return parseCube(generate(config, draft ? 17 : 33).text);
}

export function renderPixels(pixels, cube, mix = 1) {
  const rgb = [0, 0, 0];
  if (!mix || !cube) return pixels;
  for (let i = 0; i < pixels.length; i += 4) {
    for (let c = 0; c < 3; c++) rgb[c] = pixels[i + c] / 255;
    const graded = sampleCube(cube, rgb);
    for (let c = 0; c < 3; c++) {
      const value = mix === 1 ? graded[c] : rgb[c] + mix * (graded[c] - rgb[c]);
      pixels[i + c] = Math.round(value * 255);
    }
  }
  return pixels;
}
