import { defineConfig, globalIgnores } from 'eslint/config';
import jsdoc from 'eslint-plugin-jsdoc';
import perfectionist from 'eslint-plugin-perfectionist';
import reactHooks from 'eslint-plugin-react-hooks';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import unocss from '@unocss/eslint-config/flat';

import longIfCurly from './scripts/eslint/long-if-curly';
import moduleImports from './scripts/eslint/module-imports';
import objectFunctionSpacing from './scripts/eslint/object-function-spacing';
import sortObjectProps from './scripts/eslint/sort-object-props';

// 源码别名与 npm 依赖分组排列
const sourceAlias = '^@(?:apps|playground)/';

const typeMemberOrder = {
  type: 'alphabetical',
  ignoreCase: true,
  groups: ['unknown', 'method'],
};

// 提前退出，return 和 throw 同等对待
const earlyExit = {
  selector: 'IfStatement[consequent.type="ReturnStatement"], IfStatement[consequent.type="ThrowStatement"]',
};

export default defineConfig(
  {
    plugins: { local: { rules: {
      'long-if-curly': longIfCurly,
      'module-imports': moduleImports,
      'object-function-spacing': objectFunctionSpacing,
      'sort-object-props': sortObjectProps,
    } } },
  },
  {
    files: ['packages/playground/{src,scripts}/**/*.{ts,tsx}'],
    rules: {
      'local/module-imports': 'error',
      'no-restricted-imports': ['error', {
        paths: ['@playground/core', '@playground/common', '@playground/iframe'],
        patterns: ['**/apps/**', '@apps/*', 'tdesign-playground/*'],
      }],
    },
  },
  {
    files: ['apps/*/{src/**/*,vite.config}.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['@playground/*', '**/packages/playground/**'] }] },
  },
  globalIgnores(['**/.generated/', '**/.vercel/', '**/dist/']),
  {
    files: ['*.js', '*.ts', 'scripts/eslint/**/*.ts', 'tests/**/*.ts', 'packages/*/tests/**/*.ts', 'packages/playground/scripts/**/*.{js,ts}'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['*.ts', 'apps/*/vite.config.ts', 'packages/*/uno.config.ts', 'packages/playground/scripts/**/*.ts', 'scripts/eslint/**/*.ts', 'tests/**/*.ts', '{apps,packages}/*/src/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'separate-type-imports' }],
    },
  },
  {
    files: ['{apps,packages}/*/src/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      'react-hooks': {
        meta: reactHooks.meta,
        rules: reactHooks.rules,
      },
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
          ...['key', 'ref', 'id', 'className'].map(name => ({
            groupName: name,
            elementNamePattern: `^${name}$`,
          })),
          {
            groupName: 'callbacks',
            elementNamePattern: '^on[A-Z]',
          },
        ],
      }],
      'perfectionist/sort-interfaces': ['error', typeMemberOrder],
      'perfectionist/sort-object-types': ['error', typeMemberOrder],
      'local/sort-object-props': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    files: ['{apps,packages}/*/src/**/*.{ts,tsx}'],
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
    plugins: {
      jsdoc,
      perfectionist,
      'simple-import-sort': simpleImportSort,
    },
    rules: {
      curly: ['error', 'multi-line'],
      // 多个属性的 JSX 标签按属性换行
      '@stylistic/jsx-first-prop-new-line': ['error', 'multiprop'],
      '@stylistic/jsx-max-props-per-line': ['error', { maximum: 1 }],
      // 多个成员的花括号列表按成员换行，导入、导出和解构除外
      '@stylistic/list-style': ['error', {
        overrides: {
          '{}': {
            singleLine: {
              maxItems: 1,
              spacing: 'always',
            },
          },
          ExportNamedDeclaration: 'off',
          ImportDeclaration: 'off',
          ObjectPattern: 'off',
        },
      }],
      'local/long-if-curly': ['error', { maxLength: 100 }],
      'local/object-function-spacing': 'error',
      // 单独的单行 if 由长度规则控制
      'no-restricted-syntax': ['error', {
        selector: 'IfStatement[alternate][consequent.type!="BlockStatement"]',
        message: 'if-else 的分支必须使用花括号',
      }, {
        selector: 'IfStatement > :not(BlockStatement):not(IfStatement).alternate',
        message: 'else 分支必须使用花括号',
      }, {
        selector: 'IfStatement > IfStatement.alternate[consequent.type!="BlockStatement"]',
        message: 'else if 分支必须使用花括号',
      }, {
        selector: 'ForStatement[body.type!="BlockStatement"]',
        message: 'for 循环必须使用花括号',
      }, {
        selector: 'ForInStatement[body.type!="BlockStatement"]',
        message: 'for 循环必须使用花括号',
      }, {
        selector: 'ForOfStatement[body.type!="BlockStatement"]',
        message: 'for 循环必须使用花括号',
      }, {
        // 连续的标签可共用一个语句块，分支内的全部语句都应在该块中
        selector: 'SwitchCase[consequent.length>0]:not([consequent.length=1][consequent.0.type="BlockStatement"])',
        message: 'switch 的 case 和 default 分支必须使用花括号',
      }],
      '@stylistic/padding-line-between-statements': [
        'error',
        {
          blankLine: 'always',
          prev: '*',
          next: ['function', 'class'],
        },
        {
          blankLine: 'always',
          prev: ['function', 'class', 'block-like'],
          next: '*',
        },
        {
          blankLine: 'never',
          prev: ['function', 'class', 'block-like'],
          next: 'return',
        },
        // 函数声明和后续渲染之间空行
        {
          blankLine: 'always',
          prev: 'function',
          next: 'return',
        },
        // 提前 return 与后续逻辑之间空行，连续的提前退出和随后的 return 保持紧挨
        {
          blankLine: 'always',
          prev: { selector: 'IfStatement[consequent.type="ReturnStatement"]' },
          next: '*',
        },
        {
          blankLine: 'never',
          prev: earlyExit,
          next: earlyExit,
        },
        {
          blankLine: 'never',
          prev: earlyExit,
          next: 'return',
        },
        {
          blankLine: 'always',
          prev: ['const', 'let', 'var'],
          next: '*',
        },
        {
          blankLine: 'any',
          prev: ['const', 'let', 'var'],
          next: ['const', 'let', 'var'],
        },
        { blankLine: 'never', prev: ['const', 'let', 'var'], next: [
          {
            selector: 'IfStatement',
            lineMode: 'singleline',
          },
          {
            selector: 'ReturnStatement',
            lineMode: 'singleline',
          },
        ] },
        {
          blankLine: 'never',
          prev: {
            selector: 'VariableDeclaration',
            lineMode: 'singleline',
          },
          next: {
            selector: 'ExpressionStatement',
            lineMode: 'singleline',
          },
        },
        {
          blankLine: 'always',
          prev: '*',
          next: ['export', 'interface', 'type', 'enum'],
        },
        {
          blankLine: 'always',
          prev: ['export', 'interface', 'type', 'enum'],
          next: '*',
        },
        {
          blankLine: 'any',
          prev: ['export', 'interface', 'type', 'enum'],
          next: ['export', 'interface', 'type', 'enum'],
        },
        {
          blankLine: 'always',
          prev: 'import',
          next: '*',
        },
        {
          blankLine: 'any',
          prev: 'import',
          next: 'import',
        },
        {
          blankLine: 'always',
          prev: 'directive',
          next: '*',
        },
        {
          blankLine: 'any',
          prev: 'directive',
          next: 'directive',
        },
      ],
      'jsdoc/multiline-blocks': ['error', {
        noSingleLineBlocks: true,
        singleLineTags: [],
      }],
      'no-nested-ternary': 'error',
      'perfectionist/sort-exports': ['error', {
        type: 'natural',
        groups: ['value-export', 'type-export'],
        newlinesBetween: 1,
        partitionByComment: true,
      }],
      'perfectionist/sort-named-exports': ['error', { type: 'natural' }],
      'simple-import-sort/imports': ['error', {
        groups: [
          ['^\\u0000'],
          ['^node:'],
          ['^react(?:-dom)?(?:/|$)', '^\\w', '^@\\w'],
          [sourceAlias],
          ['^\\.'],
          ['^node:.*\\u0000$', '^react(?:-dom)?(?:/.*)?\\u0000$', '^\\w.*\\u0000$', `${sourceAlias}.*\\u0000$`, '^@\\w.*\\u0000$', '^.+\\u0000$'],
          ['^\\u0000.*\\.less$'],
        ],
      }],
    },
  },
);
