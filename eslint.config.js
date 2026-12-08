// Flat ESLint config: TypeScript-aware rules for packages and apps. Astro files are
// checked by `astro check` instead.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/.wrangler/**',
      '**/dist/**',
      '**/node_modules/**',
      '**/.astro/**',
      '**/public/vendor/**',
      'packages/test-fixtures/generated/**',
      'vendor/**',
      'playwright-report/**',
      'test-results/**',
      'apps/web/src/env.d.ts',
      '**/*.astro',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node, ...globals.worker },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/no-explicit-any': 'error',
      // Declaration files describe untyped third-party modules.
      // import() type annotations are used deliberately for lazily loaded modules.
      '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports', fixStyle: 'inline-type-imports', disallowTypeAnnotations: false }],
      'no-control-regex': 'off',
    },
  },
  {
    files: ['**/*.d.ts'],
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },
  {
    // The public site's tiny progressive-enhancement script is plain ES5-style JS.
    files: ['apps/web/public/js/**/*.js', 'apps/workspace/public/*.js'],
    languageOptions: { sourceType: 'script' },
    rules: { 'no-var': 'off', 'no-empty': 'off' },
  },
);
