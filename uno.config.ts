import { defineConfig, presetWind4 } from 'unocss';

import { TDESIGN_THEME, token } from './uno.theme';

import type { Rule } from 'unocss';

const TEXT = {
  primary: '--td-text-color-primary',
  secondary: '--td-text-color-secondary',
  placeholder: '--td-text-color-placeholder',
  disabled: '--td-text-color-disabled',
  anti: '--td-text-color-anti',
  'anti-secondary': '--td-font-white-2',
  link: '--td-text-color-link',
} as const;

const BACKGROUND = {
  mask: '--td-mask-active',
  page: '--td-bg-color-page',
  container: '--td-bg-color-container',
  'container-hover': '--td-bg-color-container-hover',
  'container-active': '--td-bg-color-container-active',
  secondary: '--td-bg-color-secondarycontainer',
  'secondary-hover': '--td-bg-color-secondarycontainer-hover',
  'secondary-active': '--td-bg-color-secondarycontainer-active',
  component: '--td-bg-color-component',
  'component-hover': '--td-bg-color-component-hover',
  'component-active': '--td-bg-color-component-active',
  'component-disabled': '--td-bg-color-component-disabled',
  special: '--td-bg-color-specialcomponent',
} as const;

const BORDER = {
  stroke: '--td-component-stroke',
  component: '--td-component-border',
} as const;

/**
 * 按 TDesign 原始编号生成色阶
 */
function colorScale(name: string, count: number) {
  return Object.fromEntries(Array.from({ length: count }, (_, index) => [index + 1, token(`${name}-${index + 1}`)]));
}

/**
 * 生成动作色的色阶与交互态
 */
function actionColor(name: 'brand' | 'warning' | 'error' | 'success') {
  return {
    DEFAULT: token(`${name}-color`),
    hover: token(`${name}-color-hover`),
    active: token(`${name}-color-active`),
    focus: token(`${name}-color-focus`),
    disabled: token(`${name}-color-disabled`),
    light: token(`${name}-color-light`),
    'light-hover': token(`${name}-color-light-hover`),
    ...colorScale(`${name}-color`, 10),
  };
}

/**
 * 只生成指定属性的工具类，避免文字角色被当成背景色
 */
function paintRules(prefix: string, property: string, tokens: Record<string, string>): Rule[] {
  return Object.entries(tokens).map(([name, variable]) => [`${prefix}-td-${name}`, { [property]: `var(${variable})` }]);
}

export default defineConfig({
  presets: [presetWind4({ preflights: { reset: false } })],
  preflights: [
    {
      layer: 'base',
      getCSS: () => `
        :root {
          --mono: "SFMono-Regular", Consolas, "Liberation Mono", monospace;
          --workspace-bg: #f4f6fa;
          --workspace-stroke: #dce2eb;
          color-scheme: light;
          color: var(--td-text-color-primary);
          background: var(--td-bg-color-page);
          font: var(--td-font-body-medium);
        }
        :root[theme-mode='dark'] {
          --workspace-bg: var(--td-bg-color-page);
          --workspace-stroke: var(--td-component-stroke);
          color-scheme: dark;
        }
        *, *::before, *::after { box-sizing: border-box; }
        body { margin: 0; min-width: 300px; }
        h1, h2, h3, p, pre { margin: 0; }
        kbd, pre { font-family: var(--mono); }
        pre { overflow: auto; }
      `,
    },
  ],
  theme: {
    ...TDESIGN_THEME,
    font: { mono: 'var(--mono)' },
    colors: {
      td: {
        ...actionColor('brand'),
        container: token('bg-color-container'),
        gray: colorScale('gray-color', 14),
        warning: actionColor('warning'),
        error: actionColor('error'),
        success: actionColor('success'),
      },
      workspace: {
        page: 'var(--workspace-bg)',
        stroke: 'var(--workspace-stroke)',
      },
    },
    shadow: {
      td: token('shadow-2'),
      'td-sm': token('shadow-1'),
      'td-lg': token('shadow-3'),
    },
  },
  rules: [
    ...paintRules('text', 'color', TEXT),
    ...paintRules('bg', 'background-color', BACKGROUND),
    ...paintRules('border', 'border-color', BORDER),
  ],
});
