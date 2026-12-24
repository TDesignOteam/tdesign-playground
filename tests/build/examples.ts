import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { describe, test } from 'node:test';

import { project } from '@apps/tdesign';
import { COMPOSITION_API_VERSION, RUNTIMES } from '@playground/common';

const vendor = new URL('../../dist/vendor/', import.meta.url);

describe('examples', () => {
  for (const environment of project.environments) {
    const { framework, packageName, version, entry } = environment;

    test(`${framework} 内置示例可从同源加载默认依赖`, async () => {
      const files = [entry.script, entry.style].map(file => `${packageName}@${version}/${file}`);

      if (framework !== 'react') {
        const vue = RUNTIMES[framework];
        assert.match(vue.file, /^dist\/vue\.runtime\./);
        files.push(`vue@${vue.version}/${vue.file}`);
      }

      if (framework === 'vue') {
        files.push(`@vue/composition-api@${COMPOSITION_API_VERSION}/dist/vue-composition-api.prod.js`);
      }

      for (const file of files) {
        assert.ok((await readFile(new URL(file, vendor))).length > 0);
      }
    });
  }

  test('动态预览只授权启动脚本和一次 Blob 加载，不开放字符串求值或 Worker', async () => {
    const html = await readFile(new URL('../../dist/preview.html', import.meta.url), 'utf8');
    const script = html.match(/<script>([\s\S]+?)<\/script>/)![1];
    const hash = createHash('sha256').update(script).digest('base64');
    assert.ok(html.includes(`script-src 'sha256-${hash}' blob:;`));
    assert.ok(html.includes('worker-src \'none\''));
    assert.doesNotMatch(html, /unsafe-eval|new Function\(/);
    const host = await readFile(new URL('../../dist/index.html', import.meta.url), 'utf8');
    assert.match(host, /script-src 'self';/);
    assert.match(host, /worker-src 'self';/);
  });
});
