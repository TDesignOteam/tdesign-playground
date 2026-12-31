import { cp, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { normalizePath } from 'vite';

import { buildGuide } from './guide';
import { buildPreviewPage } from './preview';

import type { Plugin } from 'vite';
import type { ProjectConfig } from '@playground/common/config';

const GUIDE_INDEX = '/guide/index.html';

/**
 * 在生成产物更新后刷新对应的开发页面
 */
export function watchGeneratedPages(
  root: URL,
  destination: URL,
  project: ProjectConfig,
  initialPreviewSources: string[],
): Plugin {
  const docs = new URL('docs/', root);
  const guideSource = new URL('guide.md', docs);
  const skillSource = normalizePath(fileURLToPath(new URL('SKILL.md', docs)));
  const themeSource = normalizePath(fileURLToPath(new URL('../src/common/theme.ts', import.meta.url)));
  const guideSources = [guideSource, new URL('./guide/index.css', import.meta.url), new URL('./guide/client.ts', import.meta.url)]
    .map(url => normalizePath(fileURLToPath(url))).concat(themeSource);
  let previewSources = new Set(initialPreviewSources);
  let pendingBuild = Promise.resolve();

  return {
    name: 'playground-generated-pages',
    apply: 'serve',

    configureServer(server) {
      server.watcher.add([...guideSources, skillSource, ...previewSources]);

      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split('?')[0];
        const guideDirectory = `${server.config.base}guide/`;
        if (path !== guideDirectory && path !== `${guideDirectory}index.html`) return next();

        try {
          const html = await readFile(new URL('guide/index.html', destination), 'utf8');
          // 仅允许开发版说明页连接同源 Vite 客户端
          const devHtml = html.replace('default-src \'none\';', 'default-src \'none\'; connect-src \'self\';');
          const transformedHtml = await server.transformIndexHtml(GUIDE_INDEX, devHtml);
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.end(transformedHtml);
        } catch (error) {
          next(error);
        }
      });
    },

    async hotUpdate({ file, server }) {
      if (this.environment.name !== 'client') return;

      const guideChanged = guideSources.includes(file);
      const previewChanged = previewSources.has(file);
      const skillChanged = file === skillSource;
      if (!guideChanged && !previewChanged && !skillChanged) return;

      // 按变更顺序生成产物，避免连续保存时旧产物覆盖新产物
      const rebuild = pendingBuild.then(async () => {
        if (skillChanged) await cp(file, new URL('SKILL.md', destination));

        if (guideChanged) {
          await buildGuide(guideSource, project, destination);
          this.environment.hot.send({
            type: 'full-reload',
            path: GUIDE_INDEX,
          });
        }

        if (previewChanged) {
          previewSources = new Set(await buildPreviewPage(root, destination, project.name));
          server.watcher.add([...previewSources]);
          // 沙盒页面不连接 Vite，刷新工作区以载入新的沙盒
          this.environment.hot.send({ type: 'full-reload' });
        }
      });

      pendingBuild = rebuild.catch(() => {});
      await rebuild;
      // 共享主题模块仍由 Vite 更新工作区
      if (file !== themeSource) return [];
    },
  };
}
