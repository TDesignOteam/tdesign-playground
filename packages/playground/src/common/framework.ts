import vue from 'vue-template-compiler/package.json' with { type: 'json' };
import vueNext from '@vue/compiler-sfc/package.json' with { type: 'json' };

import manifest from '../../package.json' with { type: 'json' };

export const COMPOSITION_API_VERSION = manifest.devDependencies['@vue/composition-api'];

export const RUNTIMES = {
  react: { label: 'React', package: 'react', version: manifest.dependencies.react },
  vue: { label: 'Vue', package: 'vue', version: vue.version },
  'vue-next': { label: 'Vue Next', package: 'vue', version: vueNext.version },
} as const;

export type Framework = keyof typeof RUNTIMES;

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
