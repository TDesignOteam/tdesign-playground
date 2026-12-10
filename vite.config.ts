import UnoCSS from 'unocss/vite';
import { defineConfig } from 'vite';

import { buildFrame } from './scripts/iframe.ts';

import type { UserConfig } from 'vite';

export default defineConfig(async (): Promise<UserConfig> => {
  await buildFrame();

  return {
    plugins: [UnoCSS()],
    resolve: { dedupe: ['react', 'react-dom'] },
    publicDir: '.generated/public',
    worker: { format: 'es' },
  };
});
