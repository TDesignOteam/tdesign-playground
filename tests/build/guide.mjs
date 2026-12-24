import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import { buildGuide } from '../../packages/playground/scripts/guide/index.ts';

test('从同一 Markdown 发布静态页面、章节目录和原文', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'playground-guide-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = pathToFileURL(join(dir, 'source.md'));
  await writeFile(source, [
    '# A&B 使用说明',
    '',
    '## 快速开始 <!-- #start -->',
    '',
    '{{frameworks}}',
    '',
    '**运行示例**后查看[工作区](../)。',
    '',
    '## 操作录制与复现 <!-- #replay -->',
    '',
    '达到 {{maxSteps}} 步或 {{maxSeconds}} 秒时结束。',
    '',
    '<script>demo</script>',
    '',
  ].join('\n'));

  const env = { framework: 'react', packageName: 'demo', version: '1.0.0' };
  await buildGuide(source, [env], pathToFileURL(dir + '/'));
  const [html, md, css] = await Promise.all([
    readFile(join(dir, 'guide/index.html'), 'utf8'),
    readFile(join(dir, 'guide.md'), 'utf8'),
    readFile(join(dir, 'guide/index.css'), 'utf8'),
  ]);

  for (const output of [html, md]) {
    assert.match(output, /demo@1\.0\.0/);
    assert.match(output, /\?framework=react/);
    assert.match(output, /达到 \d+ 步或 \d+ 秒时结束/);
  }
  assert.ok(md.includes('**运行示例**'));
  assert.ok(md.includes('<script>demo</script>'));
  assert.match(html, /<title>A&amp;B 使用说明<\/title>/);
  assert.ok(html.includes('<strong>运行示例</strong>'));
  assert.ok(html.includes('<li>React 18.3.1 · <code>demo@1.0.0</code>'));
  assert.ok(html.includes('<a href="#start">快速开始</a>'));
  assert.ok(html.includes('<h2 id="replay">操作录制与复现</h2>'));
  assert.ok(html.includes('&lt;script&gt;demo&lt;/script&gt;'));
  assert.ok(html.includes('<link rel="stylesheet" href="./index.css">'));
  assert.doesNotMatch(html, /<(?:script|style)\b/);
  assert.match(css, /--td-bg-color-page:/);
  assert.ok(css.includes('.guide-content'));
});
