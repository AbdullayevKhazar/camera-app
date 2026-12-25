const { defineConfig, globalIgnores } = require('eslint/config');
const js = require('@eslint/js');
const hooks = require('eslint-plugin-react-hooks');
const ts = require('typescript-eslint');

module.exports = defineConfig([
  globalIgnores(['.expo/**', 'dist/**', 'coverage/**', 'ios/**', 'android/**']),
  js.configs.recommended,
  { files: ['eslint.config.js'], languageOptions: { sourceType: 'commonjs' } },
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [ts.configs.recommended, hooks.configs.flat.recommended],
  },
]);
