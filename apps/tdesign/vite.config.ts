import { fileURLToPath } from 'node:url';

import { playground } from 'tdesign-playground/vite';
import { defineConfig, mergeConfig } from 'vite';
import react from '@vitejs/plugin-react';

import { project } from './src/config';

import type { Plugin } from 'vite';

// Vite 断线后通过 Blob SharedWorker 探测开发服务是否恢复
const hmrReconnect: Plugin = {
  name: 'tdesign-hmr-reconnect',
  apply: 'serve',

  transformIndexHtml(html, { path }) {
    if (path === '/guide/index.html') {
      return html.replace('script-src \'self\';', 'script-src \'self\'; worker-src blob:;');
    }
    return html.replace('worker-src \'self\';', 'worker-src \'self\' blob:;');
  },
};

export default defineConfig(async ({ command, mode }) => mergeConfig(
  await playground(new URL('./', import.meta.url), project, command),
  {
    plugins: [react(), hmrReconnect],
    build: {
      outDir: fileURLToPath(new URL(mode === 'runner' ? '../../dist-runner/' : '../../dist/', import.meta.url)),
      emptyOutDir: true,
      ...(mode === 'runner' ? { rollupOptions: { input: fileURLToPath(new URL('./runner.html', import.meta.url)) } } : {}),
    },
  },
));
