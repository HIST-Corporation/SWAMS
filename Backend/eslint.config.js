import js from '@eslint/js';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

/**
 * Flat ESLint config for the SWAMS backend (Section 10, Quality). Mirrors the
 * frontend rule set where it applies: Node globals only, no unused bindings,
 * no stray console output, and Prettier owns formatting.
 */
export default [
  js.configs.recommended,
  {
    languageOptions: { globals: globals.node },
    rules: {
      'no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'prefer-const': 'error',
      eqeqeq: ['error', 'smart'],
    },
  },
  // Debug helpers and seed/test scripts print progress by design.
  {
    files: ['tests/**', 'scripts/**', 'prisma/**', '*.mjs'],
    rules: { 'no-console': 'off' },
  },
  prettier,
];
