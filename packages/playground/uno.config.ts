import { defineConfig, presetWind4 } from 'unocss';

import type { Rule } from 'unocss';

const COMPONENT_SIZES = ['xxxs', 'xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', 'xxxl', 'xxxxl', 'xxxxxl'] as const;

const TEXT_STYLES = {
  'td-body-sm': 'body-small',
  'td-body-md': 'body-medium',
  'td-body-lg': 'body-large',
  'td-title-sm': 'title-small',
  'td-title-md': 'title-medium',
  'td-title-lg': 'title-large',
  'td-title-xl': 'title-extraLarge',
} as const;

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
 * 引用 TDesign CSS 变量
 */
function token(name: string) {
  return `var(--td-${name})`;
}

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
 * 生成指定属性的工具类
 */
function paintRules(prefix: string, property: string, tokens: Record<string, string>): Rule[] {
  return Object.entries(tokens).map(([name, variable]) => [`${prefix}-td-${name}`, { [property]: `var(${variable})` }]);
}

export default defineConfig({
  presets: [presetWind4({ preflights: { reset: false } })],
  theme: {
    spacing: {
      ...Object.fromEntries(Array.from({ length: 16 }, (_, index) => [`td-${index + 1}`, token(`size-${index + 1}`)])),
      ...Object.fromEntries(COMPONENT_SIZES.map(size => [`td-comp-${size}`, token(`comp-size-${size}`)])),
    },
    text: Object.fromEntries(Object.entries(TEXT_STYLES).map(([name, role]) => [
      name,
      {
        fontSize: token(`font-size-${role}`),
        lineHeight: token(`line-height-${role}`),
      },
    ])),
    radius: {
      td: token('radius-default'),
      'td-sm': token('radius-small'),
      'td-md': token('radius-medium'),
      'td-lg': token('radius-large'),
      'td-xl': token('radius-extraLarge'),
      'td-full': token('radius-round'),
    },
    font: { mono: 'var(--mono)' },
    colors: {
      td: {
        ...actionColor('brand'),
        gray: colorScale('gray-color', 14),
        warning: actionColor('warning'),
        error: actionColor('error'),
        success: actionColor('success'),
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
