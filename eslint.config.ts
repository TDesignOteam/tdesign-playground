import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import unocss from '@unocss/eslint-config/flat';
import { defineConfig, globalIgnores } from 'eslint/config';
import jsdoc from 'eslint-plugin-jsdoc';
import perfectionist from 'eslint-plugin-perfectionist';
import reactHooks from 'eslint-plugin-react-hooks';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const typeMemberOrder = {
  type: 'alphabetical',
  ignoreCase: true,
  groups: ['unknown', 'callbacks'],
  customGroups: [{ groupName: 'callbacks', elementNamePattern: '^on[A-Z]' }],
};

export default defineConfig(
  globalIgnores(['.generated/', '.vercel/', 'dist/']),
  {
    files: ['*.js', '*.ts', 'scripts/**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['*.ts', 'src/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'separate-type-imports' }],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: {
      perfectionist,
      'react-hooks': { meta: reactHooks.meta, rules: reactHooks.rules },
    },
    rules: {
      'perfectionist/sort-classes': ['error', {
        type: 'alphabetical',
        ignoreCase: true,
        groups: [
          'index-signature',
          ['readonly-property', 'readonly-accessor-property'],
          ['property', 'accessor-property'],
          'static-block',
          'constructor',
          ['static-get-method', 'static-set-method'],
          ['protected-static-get-method', 'protected-static-set-method'],
          ['private-static-get-method', 'private-static-set-method'],
          ['get-method', 'set-method'],
          ['protected-get-method', 'protected-set-method'],
          ['private-get-method', 'private-set-method'],
          ['static-method', 'static-function-property'],
          ['protected-static-method', 'protected-static-function-property'],
          ['private-static-method', 'private-static-function-property'],
          ['method', 'function-property'],
          ['protected-method', 'protected-function-property'],
          ['private-method', 'private-function-property'],
          'unknown',
        ],
      }],
      'perfectionist/sort-jsx-props': ['error', {
        type: 'alphabetical',
        ignoreCase: true,
        groups: ['key', 'ref', 'id', 'className', 'unknown', 'callbacks'],
        customGroups: [
          ...['key', 'ref', 'id', 'className'].map(name => ({ groupName: name, elementNamePattern: `^${name}$` })),
          { groupName: 'callbacks', elementNamePattern: '^on[A-Z]' },
        ],
      }],
      'perfectionist/sort-interfaces': ['error', typeMemberOrder],
      'perfectionist/sort-object-types': ['error', typeMemberOrder],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [unocss],
    rules: {
      'unocss/order': ['error', { unoFunctions: ['classNames', 'clsx'] }],
      'unocss/order-attributify': 'off',
    },
  },
  {
    files: ['**/*.{js,ts,tsx}'],
    extends: [stylistic.configs.customize({
      indent: 2,
      quotes: 'single',
      semi: true,
      jsx: true,
      arrowParens: false,
      braceStyle: '1tbs',
      quoteProps: 'as-needed',
    })],
    plugins: { jsdoc, 'simple-import-sort': simpleImportSort },
    rules: {
      curly: ['error', 'multi-line'],
      'jsdoc/multiline-blocks': ['error', { noSingleLineBlocks: true, singleLineTags: [] }],
      'no-nested-ternary': 'error',
      'simple-import-sort/imports': ['error', {
        groups: [
          ['^\\u0000'],
          ['^node:'],
          ['^react(?:-dom)?(?:/|$)', '^@?\\w'],
          ['^\\.'],
          ['^.+\\.module\\.css$'],
          ['^node:.*\\u0000$', '^react(?:-dom)?(?:/.*)?\\u0000$', '^@?\\w.*\\u0000$', '^.+\\u0000$'],
        ],
      }],
      'simple-import-sort/exports': 'error',
    },
  },
);
