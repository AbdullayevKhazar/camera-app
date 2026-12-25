import { mkdirSync, writeFileSync } from 'node:fs';
// SDR sRGB. Columns: contrast, chroma, warmth, teal shadows, black lift.
// Each row defines the complete look. Red varies fastest in the lattice.
const recipes = {
  'Cinema 35': [1.13, 0.88, 0.06, 0.12, 0.035],
  'Tokyo Night': [1.21, 1.24, -0.08, 0.18, 0.025],
  Nordic: [0.94, 0.65, -0.09, 0.04, 0.06],
  'Golden Hour': [1.06, 1.14, 0.18, -0.03, 0.025],
  'Vintage 90': [0.93, 0.81, 0.1, -0.05, 0.11],
  Midnight: [1.34, 0.78, -0.15, 0.08, 0.01],
  Noir: [1.29, 0, 0, 0, 0.018],
  'Soft Portrait': [0.91, 0.92, 0.055, 0.015, 0.044],
  Desert: [1.13, 0.78, 0.155, -0.08, 0.05],
  Emerald: [1.12, 1.04, 0.025, 0.22, 0.02],
  'Blue Steel': [1.18, 0.55, -0.14, 0.12, 0.04],
  'Rose Dust': [0.96, 0.76, 0.04, -0.16, 0.08],
  Chrome: [1.2, 1.32, 0.012, 0.035, 0.012],
  'Silver Mist': [0.88, 0, -0.035, 0.02, 0.075],
  Sunprint: [1.24, 1.16, 0.14, 0.07, 0.04],
  Latte: [0.92, 0.55, 0.12, -0.09, 0.08],
  Glacier: [1.09, 0.95, -0.18, 0.1, 0.03],
  'Olive Film': [1.05, 0.76, 0.13, 0.19, 0.07],
  Dusk: [1.08, 0.94, -0.07, -0.14, 0.06],
  Sepia: [1.05, 0.12, 0.16, -0.045, 0.06],
  'Deep Sea': [1.28, 0.86, -0.17, 0.24, 0.01],
  Pearl: [0.85, 0.86, 0.02, 0.01, 0.06],
};
const dir = 'modules/frame/ios/Looks';
mkdirSync(dir, { recursive: true });
for (const [name, [contrast, chroma, warm, teal, lift]] of Object.entries(recipes)) {
  const lines = ['TITLE "' + name + '"', 'LUT_3D_SIZE 33'];
  for (let b = 0; b <= 32; b++)
    for (let g = 0; g <= 32; g++)
      for (let r = 0; r <= 32; r++) {
        const y = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 32;
        const t = y + 4 * (contrast - 1) * y * (1 - y) * (y - 0.5);
        const w = warm * y * (1 - y) * 2,
          h = teal * (1 - y) ** 2;
        lines.push(
          [r, g, b]
            .map((x, i) =>
              Math.max(
                0,
                Math.min(
                  1,
                  lift +
                    (1 - lift) * (t + (x / 32 - y) * chroma) +
                    [w - h, 0.26 * w + 0.44 * h, h * 0.62 - w][i],
                ),
              ).toFixed(5),
            )
            .join(' '),
        );
      }
  writeFileSync(dir + '/' + name + '.cube', lines.join('\n') + '\n');
}
writeFileSync(
  'src/features/filters/looks.ts',
  'export const looks = [\n' +
    Object.keys(recipes)
      .map((k) => "  '" + k + "',\n")
      .join('') +
    '];\n',
);
