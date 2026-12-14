// ESLint for the page. The page is ES modules, loaded by the browser as they are (no build).
// The page tests in tests/PadAtlas.Tests/page are the bodies of functions, not whole scripts,
// and are left out.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['**/bin/**', '**/obj/**', 'publish/**', 'publish-web/**', 'tests/**'] },
  js.configs.recommended,
  {
    files: ['src/PadAtlas.App/wwwroot/**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.browser } },
    rules: {
      // "catch { }" with a comment is how the page says a failure doesn't matter
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      eqeqeq: ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'warn',
    },
  },
];
