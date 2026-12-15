import { fileURLToPath } from 'node:url';

import UnoCSS from 'unocss/vite';
import { defineConfig } from 'vite';

import { buildFrame } from './scripts/iframe.ts';

import type { UserConfig } from 'vite';

const src = fileURLToPath(new URL('./src/', import.meta.url));

export default defineConfig(async (): Promise<UserConfig> => {
  await buildFrame();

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
