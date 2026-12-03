import UnoCSS from 'unocss/vite';
import { defineConfig } from 'vite';

import { buildFrame } from './scripts/iframe.js';

export default defineConfig(async () => {
  await buildFrame();

  return {
    plugins: [UnoCSS()],
    resolve: { dedupe: ['react', 'react-dom'] },
    publicDir: '.generated/public',
    worker: { format: 'es' },
  };
});
