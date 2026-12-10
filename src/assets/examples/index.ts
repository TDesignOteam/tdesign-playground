import react from './React.tsx?raw';
import vue from './Vue.vue?raw';
import vueNext from './VueNext.vue?raw';

import type { Framework } from '../../common/framework';

export const exampleSources: Record<Framework, string> = { react, vue, 'vue-next': vueNext };
