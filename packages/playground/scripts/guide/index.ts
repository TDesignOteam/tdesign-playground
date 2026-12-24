import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

import { Marked } from 'marked';

import { RUNTIMES } from '../../src/common/framework.ts';
import { MAX_DURATION, MAX_STEPS } from '../../src/common/recording.ts';

import type { Environment } from '../../src/common/project';

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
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
        links.push(`<a href="#${id}">${escapeHtml(label)}</a>`);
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

  const content = parser.parser(tokens);
  return { title: escapeHtml(title.text), navigation: links, content };
}

export async function buildGuide(source: URL, environments: Environment[], destination: URL) {
  const [template, themeStyles, guideStyles] = await Promise.all([
    readFile(source, 'utf8'),
    readFile(new URL(import.meta.resolve('tdesign-react/es/style/index.css')), 'utf8'),
    readFile(new URL('./index.css', import.meta.url), 'utf8'),
  ]);
  const frameworks = environments.map(({ framework, packageName, version }) =>
    `- ${RUNTIMES[framework].label} ${RUNTIMES[framework].version} · \`${packageName}@${version}\` · \`?framework=${framework}\``);
  const markdown = template
    .replace('{{frameworks}}', () => frameworks.join('\n'))
    .replaceAll('{{maxSteps}}', String(MAX_STEPS))
    .replaceAll('{{maxSeconds}}', String(MAX_DURATION / 1000));
  const { title, navigation, content } = renderGuide(markdown);
  const favicon = existsSync(new URL('favicon.svg', destination)) ? '<link rel="icon" type="image/svg+xml" href="../favicon.svg">\n' : '';
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'">
${favicon}<title>${title}</title>
<link rel="stylesheet" href="./index.css">
</head>
<body>
<header class="guide-header">
  <div class="guide-header__inner">
    <h1>${title}</h1>
    <div class="guide-header__actions">
      <a href="../guide.md">Markdown 原文</a>
      <a class="guide-header__workspace" href="../">打开工作区</a>
    </div>
  </div>
</header>
<main class="guide-layout">
  <nav class="guide-nav">${navigation.join('')}</nav>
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
    writeFile(new URL('index.css', guide), themeStyles + '\n' + guideStyles),
    writeFile(new URL('guide.md', destination), markdown),
  ]);
}
