import vue from 'vue-template-compiler/package.json' with { type: 'json' };
import vueNext from '@vue/compiler-sfc/package.json' with { type: 'json' };

import manifest from '../../package.json' with { type: 'json' };

export const COMPOSITION_API_VERSION = manifest.devDependencies['@vue/composition-api'];

export const RUNTIMES = {
  react: { label: 'React', package: 'react', version: manifest.dependencies.react },
  'vue-next': { label: 'Vue 3', package: 'vue', version: vueNext.version, file: 'dist/vue.runtime.global.prod.js' },
  vue: { label: 'Vue 2', package: 'vue', version: vue.version, file: 'dist/vue.runtime.min.js' },
} as const;

export type Framework = keyof typeof RUNTIMES;

export function isFramework(value: unknown): value is Framework {
  return typeof value === 'string' && Object.hasOwn(RUNTIMES, value);
}
