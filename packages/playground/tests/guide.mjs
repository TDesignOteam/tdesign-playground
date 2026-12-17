import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import { buildGuide } from '../scripts/guide.ts';

test('独立说明与 Markdown 共享项目配置，页面转义文本且无需客户端脚本', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'playground-guide-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const env = { framework: 'react', packageName: 'demo', version: '1.0.0' };
  await buildGuide({ name: 'A&B', environments: [env], versionGuide: ['依赖 <script>demo</script>'] }, pathToFileURL(dir + '/'));
  const html = await readFile(join(dir, 'guide/index.html'), 'utf8');
  const md = await readFile(join(dir, 'guide.md'), 'utf8');
  for (const text of ['demo@1.0.0', '?framework=react', 'data-repro-state', 'data-diff', '依赖']) {
    assert.ok(html.includes(text) && md.includes(text));
  }
  assert.match(html, /A&amp;B/);
  assert.doesNotMatch(html, /<script/);
  assert.match(md, /<button type="button" data-repro/);
  for (const section of ['start', 'sync', 'diff', 'replay', 'safety', 'ai']) assert.ok(html.includes('id="' + section + '"'));
});
