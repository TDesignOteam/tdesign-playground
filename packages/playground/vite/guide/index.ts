import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import less from 'less';
import { Marked } from 'marked';
import { LogoGithubFilledIcon } from 'tdesign-icons-react';

import { RUNTIMES } from '@playground/common/framework';
import { MAX_DURATION } from '@playground/common/record';

import type { Token } from 'marked';
import type { ProjectConfig } from '@playground/common/config';

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/**
 * 将标题后独立成段的 GitHub 仓库链接移到页头
 */
function renderRepository(tokens: Token[]) {
  const index = tokens.findIndex(token => token.type !== 'space');
  const paragraph = tokens[index];
  if (paragraph?.type !== 'paragraph' || paragraph.tokens?.length !== 1) return '';

  const [link] = paragraph.tokens;
  if (link.type !== 'link' || link.text !== 'GitHub') return '';
  if (!/^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/?$/.test(link.href)) return '';

  tokens.splice(index, 1);
  // 图标自带 SVG 填充属性，移除重复的内联样式以遵循说明页的内容安全策略
  const icon = renderToStaticMarkup(createElement(LogoGithubFilledIcon, { style: { fill: undefined } }));
  return `<a class="guide-header__repository" href="${escapeHtml(link.href)}" title="GitHub 仓库" target="_blank" rel="noopener noreferrer">${icon}</a>`;
}

function renderGuide(markdown: string) {
  const links: string[] = [];
  const parser = new Marked({
    renderer: {
      heading({ depth, tokens }) {
        // 二级标题末尾的 Markdown 注释为工作区提供稳定锚点
        const marker = tokens.at(-1);
        const id = marker?.type === 'html' && /^<!-- #([a-z][a-z0-9-]*) -->$/.exec(marker.raw)?.[1];
        if (depth !== 2 || !id) return false;

        const heading = tokens.slice(0, -1);
        const label = this.parser.parseInline(heading, this.parser.textRenderer).trim();
        links.push(`<a class="guide-nav__link" href="#${id}">${escapeHtml(label)}</a>`);
        return `<h2 id="${id}">${this.parser.parseInline(heading).trim()}</h2>\n`;
      },

      html({ text }) {
        return escapeHtml(text);
      },
    },
  });
  const tokens = parser.lexer(markdown);
  const title = tokens.shift();
  if (title?.type !== 'heading' || title.depth !== 1) throw new Error('使用说明须以一级标题开头。');

  const repository = renderRepository(tokens);
  const content = parser.parser(tokens);

  return {
    title: escapeHtml(title.text),
    navigation: links,
    repository,
    content,
  };
}

/**
 * 编译 TDesign 公共动效资源，供静态说明页复用
 */
async function buildMotionStyles() {
  const source = new URL(import.meta.resolve('tdesign-react/esm/style/web/utilities/_animation.less'));
  const styles = await readFile(source, 'utf8');
  const result = await less.render(styles, { filename: fileURLToPath(source) });
  return result.css;
}

export async function buildGuide(source: URL, project: Pick<ProjectConfig, 'environments' | 'storagePrefix'>, destination: URL) {
  const [template, themeStyles, motionStyles, popupStyles, guideStyles, client] = await Promise.all([
    readFile(source, 'utf8'),
    readFile(new URL(import.meta.resolve('tdesign-react/es/style/index.css')), 'utf8'),
    buildMotionStyles(),
    readFile(new URL(import.meta.resolve('tdesign-react/es/popup/style/index.css')), 'utf8'),
    readFile(new URL('./index.css', import.meta.url), 'utf8'),
    build({
      bundle: true,
      entryPoints: [fileURLToPath(new URL('./client.ts', import.meta.url))],
      format: 'iife',
      minify: true,
      target: 'es2022',
      write: false,
    }),
  ]);
  const frameworks = project.environments.map(({ framework, packageName, version }) =>
    `- ${framework} ${RUNTIMES[framework].version} · \`${packageName}@${version}\` · \`?framework=${framework}\``);
  const markdown = template
    .replace(/{{\s*frameworks\s*}}/, () => frameworks.join('\n'))
    .replaceAll(/{{\s*maxSeconds\s*}}/g, String(MAX_DURATION / 1000));
  const { title, navigation, repository, content } = renderGuide(markdown);
  const html = `<!doctype html>
<html lang="zh-CN" data-storage-prefix="${escapeHtml(project.storagePrefix)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'">
<link rel="icon" type="image/svg+xml" href="../favicon.svg">
<title>${title}</title>
<script src="./index.js"></script>
<link rel="stylesheet" href="./index.css">
</head>
<body>
<header class="guide-header">
  <div class="guide-header__inner">
    <h1 class="guide-header__title"><img class="guide-header__logo" alt="" height="28" src="../favicon.svg" width="28"><span>${title}</span></h1>
    <div class="guide-header__actions">
      ${repository}
      <a href="../guide.md">Markdown 原文</a>
      <a class="guide-header__workspace" href="../">打开工作区</a>
    </div>
  </div>
</header>
<main class="guide-layout">
  <details class="guide-nav" open>
    <summary class="guide-nav__toggle">目录</summary>
    <nav class="guide-nav__links" data-popper-placement="bottom">${navigation.join('')}</nav>
  </details>
  <article class="guide-content">
${content.trimEnd()}
  </article>
</main>
</body>
</html>
`;

  const guide = new URL('guide/', destination);
  await mkdir(guide, { recursive: true });
  await Promise.all([
    writeFile(new URL('index.html', guide), html),
    writeFile(new URL('index.css', guide), [themeStyles, motionStyles, popupStyles, guideStyles].join('\n')),
    writeFile(new URL('index.js', guide), client.outputFiles[0].text),
    writeFile(new URL('guide.md', destination), markdown),
  ]);
}
