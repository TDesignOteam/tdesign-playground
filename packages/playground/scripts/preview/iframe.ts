import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { createGenerator } from 'unocss';
import { normalizePath } from 'vite';

import unoConfig from '../../uno.config.ts';

const IFRAME_SOURCE = new URL('../../src/iframe/', import.meta.url);
// Wind4 预设共享主题依赖，复用生成器避免重建时清空工作区的状态
const iframeGenerator = createGenerator(unoConfig);

async function collectIframeSources(directory: URL): Promise<string> {
  const entries = await readdir(directory, { withFileTypes: true });
  const sources = await Promise.all(entries.map((entry) => {
    const path = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) return collectIframeSources(path);
    return /\.tsx?$/.test(entry.name) ? readFile(path, 'utf8') : '';
  }));
  return sources.join('\n');
}

async function buildIframeStyles() {
  const [generator, source] = await Promise.all([
    iframeGenerator,
    collectIframeSources(IFRAME_SOURCE),
  ]);

  // 清空规则缓存，确保每次重建都收集沙盒所需的主题变量
  generator.cache.clear();
  const { css } = await generator.generate(source, { minify: true });
  return css;
}

export async function buildIframe(root: URL, destination: URL, projectName: string) {
  await mkdir(destination, { recursive: true });
  const [{ outputFiles: [script, stylesheet], metafile }, css] = await Promise.all([
    build({
      entryPoints: [fileURLToPath(new URL('src/iframe.ts', root))],
      outfile: 'iframe.js',
      bundle: true,
      metafile: true,
      write: false,
      minify: true,
      legalComments: 'inline',

      define: { 'process.env.NODE_ENV': '"production"' },
    }),
    buildIframeStyles(),
  ]);

  // 内联脚本先统一换行格式，确保摘要与 HTML 解析后的内容一致
  const javascript = script.text.replace(/\r\n?/g, '\n');
  const hash = createHash('sha256').update(javascript).digest('base64');
  const policy = [
    'default-src \'none\'',
    `script-src 'sha256-${hash}' blob:`,
    'style-src \'unsafe-inline\'',
    'img-src data: blob:',
    'font-src data:',
    'worker-src \'none\'',
    'base-uri \'none\'',
    'form-action \'none\'',
  ].join('; ');

  await writeFile(new URL('iframe.html', destination), `
    <!doctype html>
    <html lang="zh-CN">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta http-equiv="Content-Security-Policy" content="${policy}">
        <title>${projectName} 预览</title>
        <style>${css}${stylesheet.text}</style>
      </head>
      <body>
        <div id="preview-canvas">
          <main id="root"></main>
        </div>
        <script>${javascript}</script>
      </body>
    </html>
  `);

  return Object.keys(metafile.inputs)
    .map(input => normalizePath(resolve(input)))
    .filter(input => !input.includes('/node_modules/'));
}
