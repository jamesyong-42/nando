// @ts-check
import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import { defineConfig, globalIgnores, includeIgnoreFile } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import astro from 'eslint-plugin-astro';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const gitignore = fileURLToPath(new URL('.gitignore', import.meta.url));

export default defineConfig([
  includeIgnoreFile(gitignore, 'Imported .gitignore patterns'),
  globalIgnores(['public/', 'media-sources/'], 'Static media'),

  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    name: 'project/type-information',
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    name: 'project/browser-globals',
    files: ['src/**', 'editor/client/**', 'editor/lib/**'],
    languageOptions: { globals: globals.browser },
  },
  {
    name: 'project/node-globals',
    files: [
      'scripts/**',
      'tests/**',
      'editor/*.ts',
      'editor/server/**',
      'editor/lib/**',
      '.claude/hooks/**',
      '*.config.{js,mjs,ts}',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    name: 'project/rules',
    rules: {
      // Template literals with numbers are idiomatic for CSS values (`${x}px`).
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // `promise.catch(() => {})` deliberately ignores rejected media playback.
      '@typescript-eslint/no-empty-function': ['error', { allow: ['arrowFunctions'] }],
      // `event => void doSomething()` style handlers are fine.
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      // `dataset.label || fallback` intentionally treats an empty string as missing.
      '@typescript-eslint/prefer-nullish-coalescing': [
        'error',
        { ignorePrimitives: { string: true } },
      ],
    },
  },

  astro.configs.recommended,
  astro.configs['jsx-a11y-strict'],
  {
    // Astro components and plain JS config files are not part of the TypeScript program.
    name: 'project/untyped-files',
    files: ['**/*.astro', '**/*.astro/*.ts', '**/*.{js,mjs}'],
    extends: [tseslint.configs.disableTypeChecked],
  },

  prettier,
]);
