import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { buildGuide } from '../../packages/playground/vite/guide';
import { createEnvironment } from '../helpers/environment';

describe('docs', () => {
  test('构建时生成使用说明，保留 Agent 指南中的站点地址占位符供发布时替换', async () => {
    const [guide, skill, source] = await Promise.all([
      readFile(new URL('../../dist/guide.md', import.meta.url), 'utf8'),
      readFile(new URL('../../dist/SKILL.md', import.meta.url), 'utf8'),
      readFile(new URL('../../apps/tdesign/docs/SKILL.md', import.meta.url), 'utf8'),
    ]);

    assert.doesNotMatch(guide, /{{\s*(?:frameworks|maxSeconds)\s*}}/);
    assert.match(skill, /{{\s*baseUrl\s*}}/);
    assert.equal(skill, source);
  });

  test('从同一 Markdown 发布静态页面、章节目录和原文', async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'playground-guide-'));

    t.after(() => rm(dir, {
      recursive: true,
      force: true,
    }));
    const source = pathToFileURL(join(dir, 'source.md'));
    const repository = 'https://github.com/owner/repo';

    await writeFile(source, [
      '# A&B 使用说明',
      '',
      `[GitHub](${repository})`,
      '',
      '## 快速开始 <!-- #start -->',
      '',
      '{{frameworks}}',
      '',
      '**运行示例**后查看[工作区](../)。',
      '',
      '## 操作录制与复现 <!-- #replay -->',
      '',
      '达到 {{maxSeconds}} 秒时结束。',
      '',
      '<script>demo</script>',
      '',
    ].join('\n'));

    const env = createEnvironment();
    await writeFile(join(dir, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    await buildGuide(source, {
      environments: [env],
      storagePrefix: 'guide-test',
    }, pathToFileURL(dir + '/'));
    const [html, md, css, client] = await Promise.all([
      readFile(join(dir, 'guide/index.html'), 'utf8'),
      readFile(join(dir, 'guide.md'), 'utf8'),
      readFile(join(dir, 'guide/index.css'), 'utf8'),
      readFile(join(dir, 'guide/index.js'), 'utf8'),
    ]);

    for (const output of [html, md]) {
      assert.match(output, /demo@1\.0\.0/);
      assert.match(output, /\?framework=react/);
      assert.match(output, /达到 \d+ 秒时结束/);
    }

    assert.ok(md.includes('**运行示例**'));
    assert.ok(md.includes(`[GitHub](${repository})`));
    const [header, body] = html.split('</header>');
    assert.ok(header.includes(`href="${repository}"`));
    assert.ok(!body.includes(repository));
    assert.ok(md.includes('<script>demo</script>'));
    assert.match(html, /<title>A&amp;B 使用说明<\/title>/);
    assert.ok(html.includes('<link rel="icon" type="image/svg+xml" href="../favicon.svg">'));
    assert.match(html, /<img\b[^>]*src="\.\.\/favicon\.svg"/);
    assert.ok(html.includes('<strong>运行示例</strong>'));
    assert.ok(html.includes('<li>react 19.3.1 · <code>demo@1.0.0</code>'));
    assert.ok(html.includes('<a class="guide-nav__link" href="#start">快速开始</a>'));
    assert.ok(html.includes('<h2 id="replay">操作录制与复现</h2>'));
    assert.ok(html.includes('&lt;script&gt;demo&lt;/script&gt;'));
    assert.ok(html.includes('<link rel="stylesheet" href="./index.css">'));
    assert.ok(html.includes('<script src="./index.js"></script>'));
    assert.ok(html.includes('data-storage-prefix="guide-test"'));
    assert.doesNotMatch(html, /<(?:script|style)\b(?![^>]*\bsrc=)/);
    assert.ok(client.length > 0);
    assert.ok(css.length > 0);
  });
});
