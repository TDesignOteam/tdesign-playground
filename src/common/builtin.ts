import { dependencies, devDependencies } from '../../package.json';

export const BUILTIN = {
  react: dependencies['tdesign-react'],
  vue: devDependencies['tdesign-vue'],
  'vue-next': devDependencies['tdesign-vue-next'],
};

export const COMPOSITION_API_VERSION = devDependencies['@vue/composition-api'];
