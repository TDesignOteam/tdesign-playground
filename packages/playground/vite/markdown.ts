import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { Plugin, PreviewServer, ViteDevServer } from 'vite';

function configureMarkdown(server: ViteDevServer | PreviewServer) {
  const { base, build, publicDir, root } = server.config;
  const directory = 'watcher' in server ? publicDir : resolve(root, build.outDir);

  server.middlewares.use(async (req, res, next) => {
    const path = req.url?.split('?')[0];
    if (path !== `${base}SKILL.md` && path !== `${base}guide.md`) return next();

    // Vite 默认未为 Markdown 声明字符集，直接访问时浏览器可能使用本地编码
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    if (path === `${base}guide.md`) return next();

    try {
      // 使用请求中的主机和端口，保留当前站点的部署子路径
      const protocol = 'encrypted' in req.socket && req.socket.encrypted ? 'https' : 'http';
      const baseUrl = new URL(base, `${protocol}://${req.headers.host}`);
      const template = await readFile(resolve(directory, 'SKILL.md'), 'utf8');
      res.setHeader('Cache-Control', 'no-cache');
      res.end(template.replaceAll(/{{\s*baseUrl\s*}}/g, () => baseUrl.href));
    } catch (error) {
      next(error);
    }
  });
}

export const markdown: Plugin = {
  name: 'playground-markdown',
  configurePreviewServer: configureMarkdown,
  configureServer: configureMarkdown,
};
