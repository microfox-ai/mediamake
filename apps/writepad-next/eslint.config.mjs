// Static analysis: typescript-eslint (recommended) + eslint-plugin-security + react-hooks + next.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import security from 'eslint-plugin-security';
import reactHooks from 'eslint-plugin-react-hooks';
import next from '@next/eslint-plugin-next';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['.next/**', 'node_modules/**', 'lib/core/wasm-gen/**', '.data/**', 'docs/**', 'next-env.d.ts'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  security.configs.recommended,
  { plugins: { 'react-hooks': reactHooks, '@next/next': next }, rules: { ...reactHooks.configs.recommended.rules, ...next.configs.recommended.rules } },
  { files: ['**/*.mjs', '**/*.cjs', 'cli/**', 'scripts/**', 'qa/**', 'next.config.mjs'], languageOptions: { globals: { ...globals.node } } },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off', // route handlers and tests use loose JSON; inputs are zod-validated at the boundary
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'security/detect-object-injection': 'off', // flags every obj[key]; keys here are schema-validated ids, reviewed by hand
    },
  },
);
