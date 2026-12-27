import { candidates } from './portrait/recipes.mjs';
import { richPortraits } from './portrait/rich-recipes.mjs';
import { cinema } from './cinema/recipes.mjs';
import { goldenHour } from './golden-hour/recipes.mjs';
import { chrome } from './chrome/recipes.mjs';
import { tokyoNight } from './tokyo-night/recipes.mjs';
import { noir } from './noir/recipes.mjs';

export const recipeCollections = [
  ['Soft Portrait', 'soft-portrait', [...candidates, ...richPortraits]],
  ['Cinema', 'cinema', cinema],
  ['Golden Hour', 'golden-hour', goldenHour],
  ['Chrome', 'chrome', chrome],
  ['Tokyo Night', 'tokyo-night', tokyoNight],
  ['Noir', 'noir', noir],
];
