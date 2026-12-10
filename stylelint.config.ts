import type { Config } from 'stylelint';

export default {
  extends: ['stylelint-config-standard', 'stylelint-config-recess-order'],
  ignoreFiles: ['.generated/**', '.vercel/**', 'dist/**'],
  rules: {
    'selector-class-pattern': '^[a-z][a-zA-Z0-9]*$',
  },
} satisfies Config;
