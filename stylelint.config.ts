import type { Config } from 'stylelint';

export default {
  extends: ['stylelint-config-standard', '@stylistic/stylelint-config', 'stylelint-config-recess-order'],
  ignoreFiles: ['.generated/**', '.vercel/**', 'dist/**'],
  overrides: [{
    files: ['**/*.less'],
    customSyntax: 'postcss-less',
  }],
  rules: {
    'selector-class-pattern': '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:__[a-z][a-z0-9]*(?:-[a-z0-9]+)*)?(?:--[a-z][a-z0-9]*(?:-[a-z0-9]+)*)?$',
  },
} satisfies Config;
