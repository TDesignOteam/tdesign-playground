import { version as vueVersion } from 'vue-template-compiler/package.json';
import { version as vueNextVersion } from '@vue/compiler-sfc/package.json';

export const RUNTIMES = {
  react: { label: 'React', package: 'react', version: '18.3.1' },
  'vue-next': { label: 'Vue 3', package: 'vue', version: vueNextVersion, file: 'dist/vue.runtime.global.prod.js' },
  vue: { label: 'Vue 2', package: 'vue', version: vueVersion, file: 'dist/vue.runtime.min.js' },
} as const;

export type Framework = keyof typeof RUNTIMES;

export function isFramework(value: unknown): value is Framework {
  return typeof value === 'string' && Object.hasOwn(RUNTIMES, value);
}

export function libraryPackage(framework: Framework) {
  return `tdesign-${framework}`;
}

export function iconsPackage(framework: Framework) {
  return `tdesign-icons-${framework}`;
}
