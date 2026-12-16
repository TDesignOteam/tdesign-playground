import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { createGenerator } from 'unocss';

import unoConfig from '../uno.config.ts';

const FRAME_DIRECTORY = new URL('../.generated/public/', import.meta.url);
const FRAME_SOURCE = new URL('../src/iframe/', import.meta.url);
const RUNTIME_ENTRY = fileURLToPath(new URL('index.ts', FRAME_SOURCE));

async function collectFrameSources(directory: URL): Promise<string> {
  const entries = await readdir(directory, { withFileTypes: true });
  const sources = await Promise.all(entries.map((entry) => {
    const path = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    if (entry.isDirectory()) return collectFrameSources(path);
    return /\.tsx?$/.test(entry.name) ? readFile(path, 'utf8') : '';
  }));
  return sources.join('\n');
}

async function buildFrameStyles() {
  const [generator, source] = await Promise.all([
    createGenerator(unoConfig),
    collectFrameSources(FRAME_SOURCE),
  ]);
  const { css } = await generator.generate(source, { minify: true });
  return css;
}

export async function buildFrame() {
  await mkdir(FRAME_DIRECTORY, { recursive: true });
  const [{ outputFiles: [script, stylesheet] }, css] = await Promise.all([
    build({
      entryPoints: [RUNTIME_ENTRY],
      outfile: 'preview.js',
      bundle: true,
      write: false,
      minify: true,
      legalComments: 'inline',
      alias: {
        '@app': fileURLToPath(new URL('../src/app', import.meta.url)),
        '@assets': fileURLToPath(new URL('../src/assets', import.meta.url)),
        '@common': fileURLToPath(new URL('../src/common', import.meta.url)),
        '@iframe': fileURLToPath(new URL('../src/iframe', import.meta.url)),
      },
      define: { 'process.env.NODE_ENV': '"production"' },
    }),
    buildFrameStyles(),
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

  await writeFile(new URL('preview.html', FRAME_DIRECTORY), `
    <!doctype html>
    <html lang="zh-CN">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta http-equiv="Content-Security-Policy" content="${policy}">
        <title>TDesign 预览</title>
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
}
