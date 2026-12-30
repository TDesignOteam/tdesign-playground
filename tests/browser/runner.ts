import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { build, preview } from 'vite';

import app from '../../apps/tdesign/package.json' with { type: 'json' };
import { shareHash, workspace, workspaceUrl } from './helpers/workspace';

import type { createRunner } from '../../packages/playground/src/runner';

declare global { var runPlayground: ReturnType<typeof createRunner>; }

test('独立面板可以纯挂载，录制真实操作并在全新双面板及分享页回放', async (t) => {
  await build({
    configFile: 'apps/tdesign/vite.config.ts',
    logLevel: 'error',
    mode: 'runner',
  });
  const server = await preview({
    configFile: false,
    build: { outDir: 'dist-runner' },
    preview: {
      host: '127.0.0.1',
      port: 0,
    },
  });

  t.after(() => server.close());
  const page = await workspace(t, '');
  const baseSha = 'a'.repeat(40);
  const headSha = 'b'.repeat(40);
  const version = app.devDependencies['tdesign-vue-next'];
  const repo = 'Tencent/tdesign-vue-next';
  const snapshot = {
    framework: 'vue-next',
    panels: [baseSha, headSha].map((sha, i) => ({
      id: i + 1,
      version: 'https://pkg.pr.new/' + repo + '/tdesign-vue-next@' + sha,
    })),
    primaryId: 1,
    review: {
      base: 'develop',
      baseSha,
      headSha,
      number: 1,
      repo,
      title: 'Example',
    },
    source: '<template><button @click="n++">Count {{ n }}</button></template><script setup>import { ref } from "vue"; const n = ref(0)</script>',
    syncEnabled: false,
    theme: 'light',
    visualDiff: false,
  };

  await page.route('https://esm.sh/pr/**', (route) => {
    const { pathname } = new URL(route.request().url());
    const file = pathname.split('/').at(-1);
    const sha = pathname.split('@').at(-1)?.split('/')[0];
    assert.ok(sha === baseSha || sha === headSha);
    const headers = { 'Access-Control-Allow-Origin': '*' };

    if (file === 'package.json') {
      return route.fulfill({
        headers,
        json: {
          name: 'tdesign-vue-next',
          version,
        },
      });
    }

    const script = file === 'tdesign.min.js';
    const marker = script
      ? 'document.documentElement.dataset.commit = "' + sha + '";'
      : ':root { --pkg-commit: ' + sha + '; }';
    const body = readFileSync('dist-runner/vendor/tdesign-vue-next@' + version + '/dist/' + file, 'utf8');

    return route.fulfill({
      body: body + '\n' + marker,
      contentType: script ? 'application/javascript' : 'text/css',
      headers,
    });
  });
  await page.goto(server.resolvedUrls!.local[0] + 'runner.html');
  const mount = () => page.evaluate(hash => globalThis.runPlayground(hash), shareHash(snapshot));
  const count = (i: number) => page.frameLocator('iframe').nth(i).getByRole('button');

  async function checkIsolation() {
    for (const [i, sha] of [baseSha, headSha].entries()) {
      const root = page.frameLocator('iframe').nth(i).locator('html');
      assert.equal(await root.getAttribute('data-commit'), sha);
      assert.equal(await root.evaluate(el => getComputedStyle(el).getPropertyValue('--pkg-commit').trim()), sha);
    }
  }

  assert.deepEqual(await mount(), [baseSha, headSha]);
  await checkIsolation();
  await page.evaluate(() => globalThis.runPlayground.startRecording(2));
  await count(1).click();
  await count(1).click();
  assert.equal(await count(0).innerText(), 'Count 0');
  const recording = await page.evaluate(() => globalThis.runPlayground.stopRecording());
  assert.equal(recording.steps.filter(step => step.action.type === 'click').length, 2);
  await mount();
  await checkIsolation();
  await page.evaluate(data => globalThis.runPlayground.replay(data), recording);
  for (const i of [0, 1]) {
    assert.equal(await count(i).innerText(), 'Count 2');
  }

  await page.goto(workspaceUrl('?framework=vue-next&pr=1' + shareHash({
    ...snapshot,
    recording,
  })));
  await page.getByText('运行并复现', { exact: true }).click();
  for (const i of [0, 1]) {
    await page.frameLocator('iframe').nth(i).getByText('Count 2').waitFor();
  }

  await checkIsolation();
});
