import { fileURLToPath } from 'node:url';

import UnoCSS from 'unocss/vite';
import { defineConfig } from 'vite';

import { buildExample } from './scripts/examples.ts';
import { buildFrame } from './scripts/iframe.ts';

import type { UserConfig } from 'vite';

const src = fileURLToPath(new URL('./src/', import.meta.url));

export default defineConfig(async (): Promise<UserConfig> => {
  await Promise.all([buildFrame(), buildExample('vue'), buildExample('vue-next'), buildExample('react')]);

  return {
    plugins: [UnoCSS()],
    resolve: {
      alias: {
        '@app': `${src}app`,
        '@assets': `${src}assets`,
        '@common': `${src}common`,
        '@iframe': `${src}iframe`,
      },
      dedupe: ['react', 'react-dom'],
    },
    publicDir: '.generated/public',
    worker: { format: 'es' },
  };
});
