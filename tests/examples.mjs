import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

for (const framework of ['vue', 'vue-next', 'react']) {
  test(`${framework} 内置示例只依赖同源文件，启动脚本匹配 CSP 摘要`, async () => {
    const root = new URL('../dist/', import.meta.url);
    const html = await readFile(new URL(`example-${framework}.html`, root), 'utf8');
    assert.doesNotMatch(html, /unsafe-eval|new Function|https?:\/\/|preview\.html/);
    const scripts = [...html.matchAll(/<script>([\s\S]+?)<\/script>/g)];
    assert.equal(scripts.length, 1);
    const hash = createHash('sha256').update(scripts[0][1]).digest('base64');
    assert.ok(html.includes(`script-src 'self' 'sha256-${hash}'`));
    const files = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(match => match[1]);
    assert.ok(files.some(file => file.startsWith(`vendor/tdesign-${framework}@`)));
    for (const file of files) {
      assert.match(file, /^vendor\//);
      assert.ok((await readFile(new URL(file, root))).length > 0);
    }
  });
}
