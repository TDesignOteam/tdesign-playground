const COMPONENT_SIZES = ['xxxs', 'xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', 'xxxl', 'xxxxl', 'xxxxxl'] as const;

const TEXT_STYLES = {
  'td-body-sm': 'body-small',
  'td-body-md': 'body-medium',
  'td-title-sm': 'title-small',
  'td-title-md': 'title-medium',
  'td-title-lg': 'title-large',
  'td-title-xl': 'title-extraLarge',
} as const;

export const TDESIGN_THEME = {
  spacing: {
    ...Object.fromEntries(Array.from({ length: 16 }, (_, index) => [`td-${index + 1}`, token(`size-${index + 1}`)])),
    ...Object.fromEntries(COMPONENT_SIZES.map(size => [`td-comp-${size}`, token(`comp-size-${size}`)])),
  },
  text: Object.fromEntries(Object.entries(TEXT_STYLES).map(([name, role]) => [
    name,
    { fontSize: token(`font-size-${role}`), lineHeight: token(`line-height-${role}`) },
  ])),
  radius: {
    td: token('radius-default'),
    'td-sm': token('radius-small'),
    'td-md': token('radius-medium'),
    'td-lg': token('radius-large'),
    'td-xl': token('radius-extraLarge'),
    'td-full': token('radius-round'),
  },
};

export function token(name: string) {
  return `var(--td-${name})`;
}
