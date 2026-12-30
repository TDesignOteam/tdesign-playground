import vue from 'vue/package.json' with { type: 'json' };
import vue26 from 'vue26/package.json' with { type: 'json' };

import manifest from '../../package.json' with { type: 'json' };

export const COMPOSITION_API_VERSION = manifest.devDependencies['@vue/composition-api'];

export const RUNTIMES = {
  react: {
    package: 'react',
    version: manifest.dependencies.react,
  },
  vue: {
    package: 'vue',
    version: vue26.version,
  },
  'vue-next': {
    package: 'vue',
    version: vue.version,
  },
} as const;

export type Framework = keyof typeof RUNTIMES;
export type VueFramework = Extract<Framework, 'vue' | 'vue-next'>;

export function isFramework(value: unknown): value is Framework {
  return typeof value === 'string' && Object.hasOwn(RUNTIMES, value);
}

/**
 * 判断 Vue 2 运行时是否内置 Composition API
 */
export function isVue27(version: string) {
  const [major, minor] = version.split('.').map(Number);
  return major === 2 && minor >= 7;
}
