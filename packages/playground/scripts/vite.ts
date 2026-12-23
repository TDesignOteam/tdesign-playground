import { existsSync } from 'node:fs';
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import UnoCSS from 'unocss/vite';

// Node.js 直接加载构建脚本，按 ESM 规则解析相对导入，因此必须保留 .ts 后缀
import { watchGeneratedPages } from './dev.ts';
import { buildGuide } from './guide/index.ts';
import { buildFrame, copyDependencies, examples } from './preview/index.ts';

import type { UserConfig } from 'vite';
import type { PlaygroundConfig } from '../src/common/project';

export async function playground(root: URL, project: Pick<PlaygroundConfig, 'environments' | 'name' | 'storagePrefix'>): Promise<UserConfig> {
  const destination = new URL('.generated/public/', root);

  // 先复制应用静态资源，再生成沙盒和说明页，避免同名文件覆盖生成产物
  const assets = new URL('public/', root);
  await rm(destination, { recursive: true, force: true });
  if (existsSync(assets)) await cp(assets, destination, { recursive: true });

  const [frameSources] = await Promise.all([
    buildFrame(root, destination, project.name),
    buildGuide(new URL('guide.md', root), project, destination),
    ...project.environments.map(env => copyDependencies(env, root, destination)),
  ]);

  return {
    root: fileURLToPath(root),
    plugins: [
      examples(root, project.environments),
      UnoCSS({ configFile: fileURLToPath(new URL('../uno.config.ts', import.meta.url)) }),
      watchGeneratedPages(root, destination, project, frameSources),
    ],
    // 开发时提前扫描按需启动的 Worker，避免首次编译时重新优化依赖并刷新页面
    optimizeDeps: {
      entries: [
        'index.html',
        fileURLToPath(new URL('../src/app/modules/**/*.worker.ts', import.meta.url)),
      ],
    },
    resolve: { tsconfigPaths: true, dedupe: ['react', 'react-dom'] },
    publicDir: fileURLToPath(destination),
    worker: { format: 'es' },
  };
}
