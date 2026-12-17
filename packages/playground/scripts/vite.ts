import { fileURLToPath } from 'node:url';

import UnoCSS from 'unocss/vite';

import { buildExample } from './examples.ts';
import { buildGuide } from './guide.ts';
import { buildFrame } from './iframe.ts';

import type { UserConfig } from 'vite';
import type { GuideProject } from './guide';

export async function playground(root: URL, project: GuideProject): Promise<UserConfig> {
  const destination = new URL('.generated/public/', root);

  await Promise.all([
    buildGuide(project, destination),
    buildFrame(root, destination, project.name),
    ...project.environments.map(env => buildExample(env, project.name, root, destination)),
  ]);

  return {
    root: fileURLToPath(root),
    plugins: [
      UnoCSS({ configFile: fileURLToPath(new URL('../uno.config.ts', import.meta.url)) }),
      {
        name: 'playground-guide',
        configureServer(server) {
          // 开发服务器默认把目录请求交给 SPA 首页。
          const guide = server.config.base + 'guide/';

          server.middlewares.use((req, _res, next) => {
            if (req.url?.split('?')[0] === guide) req.url = guide + 'index.html';
            next();
          });
        },
      },
    ],
    resolve: { tsconfigPaths: true, dedupe: ['react', 'react-dom'] },
    publicDir: fileURLToPath(destination),
    worker: { format: 'es' },
  };
}
