import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import app from '../../apps/tdesign/package.json' with { type: 'json' };
import { readShare, shareHash, workspace, workspaceUrl } from './helpers/workspace';

import type { TestContext } from 'node:test';
import type { Recording } from '@playground/common/record';
import type { ShareSnapshot } from '@playground/core/modules/share';

const version = app.devDependencies['tdesign-vue-next'];
const shared = {
  framework: 'vue-next',
  panels: [1, 2].map(id => ({
    id,
    version,
  })),
  primaryId: 1,
  syncEnabled: false,
  theme: 'light',
  visualDiff: false,
};

async function openShare(t: TestContext, options: Pick<ShareSnapshot, 'recording' | 'source'> & { visualDiff?: boolean }) {
  const page = await workspace(t, '?automation=1' + shareHash({
    ...shared,
    ...options,
  }));

  await page.waitForFunction(() => window.playground);
  return page;
}

describe('automation', () => {
  test('无分享链接时按需加载示例，切换框架后原接口指向新工作区', async (t) => {
    const page = await workspace(t, '?automation=1');
    await page.waitForFunction(() => window.playground);
    assert.equal(await page.locator('iframe').count(), 0);

    const { ids, versions } = await page.evaluate(async () => {
      const pg = window.playground!;
      const ids = await pg.load({
        framework: 'react',
        source: 'export default () => <button>React</button>',
      });
      const versions = await pg.run();

      return {
        ids,
        versions,
      };
    });

    assert.deepEqual(ids, [1]);
    assert.deepEqual(versions, [app.dependencies['tdesign-react']]);
    await page.frameLocator('iframe').getByRole('button', { name: 'React' }).waitFor();
    await assert.rejects(page.evaluate(() => window.playground!.compare()), /\[PANEL_FAILED\]/);

    const source = '<template><button @click="n++">{{ n }}</button></template><script setup>import { ref } from "vue"; const n = ref(0)</script>';
    const panels = [{
      id: 3,
      version,
    }, {
      id: 5,
      version,
    }];
    const loaded = await page.evaluate(config => window.playground!.load(config), {
      framework: 'vue-next' as const,
      panels,
      source,
    });

    assert.deepEqual(loaded, [3, 5]);
    assert.equal(await page.locator('iframe').count(), 0);
    await page.evaluate(() => window.playground!.run());
    const compare = () => page.evaluate(() => window.playground!.compare());
    assert.deepEqual((await compare()).changes, []);
    await page.frameLocator('iframe').last().getByRole('button').click();
    const result = await compare();
    assert.equal(result.primaryId, 3);
    assert.ok(result.changes.some(item => item.peerPanelId === 5 && item.kind === 'content'));
    assert.equal(result.limited, false);
    await page.frameLocator('iframe').first().getByRole('button').click();
    assert.deepEqual((await compare()).changes, []);

    const url = new URL(await page.evaluate(() => window.playground!.share()));
    assert.equal(url.search, '');
    const snapshot = readShare(url);
    assert.equal(snapshot.source, source);
    assert.equal(snapshot.framework, 'vue-next');
    assert.deepEqual(snapshot.panels.map(panel => panel.id), loaded);
    await page.goto(url.href);
    await page.getByText('运行示例', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => Boolean(window.playground)), false);
    assert.equal(await page.locator('iframe').count(), 0);
  });

  test('校验依赖和面板编号后才替换工作区，分享保留所选依赖', async (t) => {
    const page = await workspace(t, '?automation=1');
    await page.waitForFunction(() => window.playground);
    const source = '<template>Demo</template>';
    const panel = {
      extensions: ['@tdesign-vue-next/chat@1.0.0'],
      id: 2,
      runtimeVersion: '3.5.0',
      version,
    };
    const load = (panels: ShareSnapshot['panels']) => page.evaluate(data => window.playground!.load(data), {
      framework: 'vue-next' as const,
      panels,
      source,
    });

    await load([panel]);
    await assert.rejects(load([panel, panel]), /\[INVALID_CONFIG\]/);
    await assert.rejects(load([{
      ...panel,
      extensions: ['@tdesign-react/chat@1.0.0'],
    }]), /\[INVALID_CONFIG\]/);
    await assert.rejects(load([{
      ...panel,
      runtimeVersion: '2.6.14',
    }]), /\[INVALID_CONFIG\]/);
    const url = await page.evaluate(() => window.playground!.share());
    assert.deepEqual(readShare(url).panels, [panel]);
  });

  test('完整工作区录制真实操作并在双面板及普通分享页回放', async (t) => {
    const page = await workspace(t, '');
    const baseSha = 'a'.repeat(40);
    const headSha = 'b'.repeat(40);
    const repo = 'Tencent/tdesign-vue-next';
    const snapshot = {
      ...shared,
      panels: [baseSha, headSha].map((sha, i) => ({
        id: i + 1,
        version: 'https://pkg.pr.new/' + repo + '/tdesign-vue-next@' + sha,
      })),
      review: {
        base: 'develop',
        baseSha,
        headSha,
        number: 1,
        repo,
        title: 'Example',
      },
      source: '<template><button @click="n++">Count {{ n }}</button></template><script setup>import { ref } from "vue"; const n = ref(0)</script>',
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
      const body = readFileSync('dist/vendor/tdesign-vue-next@' + version + '/dist/' + file, 'utf8');

      return route.fulfill({
        body: body + '\n' + marker,
        contentType: script ? 'application/javascript' : 'text/css',
        headers,
      });
    });
    await page.goto(workspaceUrl('?automation=1' + shareHash(snapshot)));
    await page.waitForFunction(() => window.playground);
    const mount = () => page.evaluate(() => window.playground!.run());
    const count = (i: number) => page.frameLocator('iframe').nth(i).getByRole('button');

    async function checkIsolation() {
      for (const [i, sha] of [baseSha, headSha].entries()) {
        const root = page.frameLocator('iframe').nth(i).locator('html');
        assert.equal(await root.getAttribute('data-commit'), sha);
        assert.equal(await root.evaluate(el => getComputedStyle(el).getPropertyValue('--pkg-commit').trim()), sha);
      }
    }

    assert.deepEqual(await mount(), snapshot.panels.map(panel => panel.version));
    await checkIsolation();
    await page.evaluate(() => window.playground!.startRecording(2));
    await count(1).click();
    await count(1).click();
    assert.equal(await count(0).innerText(), 'Count 0');
    const recording = await page.evaluate(() => window.playground!.stopRecording());
    assert.equal(recording.steps.filter(step => step.action.type === 'click').length, 2);
    await mount();
    await checkIsolation();
    await page.evaluate(data => window.playground!.replay(data), recording);
    for (const i of [0, 1]) {
      assert.equal(await count(i).innerText(), 'Count 2');
    }

    const replayUrl = await page.evaluate(() => window.playground!.share());
    assert.deepEqual(readShare(replayUrl).review, snapshot.review);

    const click = recording.steps.find(step => step.action.type === 'click')!;
    const independent = {
      enabled: false,
      primaryId: 1,
      steps: [{
        ...click,
        delay: 0,
        panelId: 1,
      }],
    };

    await page.goto(workspaceUrl('?automation=1&framework=vue-next' + shareHash({
      ...snapshot,
      recording: independent,
    })));
    await page.waitForFunction(() => window.playground);
    const forwarded = await page.evaluate(() => window.playground!.share());
    assert.deepEqual(readShare(forwarded).recording, independent);
    await mount();
    await page.evaluate(() => window.playground!.run(true));
    assert.equal(await count(0).innerText(), 'Count 1');
    assert.equal(await count(1).innerText(), 'Count 0');

    // 替换工作台当前录制后，重新运行仍应使用分享中的独立录制
    await mount();
    await page.evaluate(data => window.playground!.replay(data), recording);
    await page.evaluate(() => window.playground!.run(true));
    assert.equal(await count(0).innerText(), 'Count 1');
    assert.equal(await count(1).innerText(), 'Count 0');

    await page.goto(replayUrl);
    assert.equal(await page.evaluate(() => Boolean(window.playground)), false);
    await page.getByText('运行并复现', { exact: true }).click();
    for (const i of [0, 1]) {
      await page.frameLocator('iframe').nth(i).getByText('Count 2').waitFor();
    }

    await checkIsolation();
  });

  test('回放需要补选文件时拒绝执行，保留手动运行能力', async (t) => {
    const recording: Recording = {
      enabled: true,
      primaryId: 1,
      steps: [{
        action: {
          extensions: ['.txt'],
          target: {
            path: [{
              count: 1,
              index: 0,
              tag: 'input',
            }],
            scope: 'demo',
          },
          type: 'files',
        },
        delay: 0,
      }],
    };
    const page = await openShare(t, {
      recording,
      source: '<template><input type="file"></template>',
    });

    await assert.rejects(page.evaluate(() => window.playground!.run(true)), /\[MISSING_FILES\]/);
    assert.equal(await page.locator('iframe').count(), 0);
    await page.evaluate(() => window.playground!.run());
    await assert.rejects(page.evaluate(data => window.playground!.replay(data), recording), /\[MISSING_FILES\]/);
  });

  test('缺少录制时先拒绝回放，直接运行时报告源码编译错误', async (t) => {
    const page = await openShare(t, { source: '<template><span></template>' });
    await assert.rejects(page.evaluate(() => window.playground!.run(true)), /\[INVALID_RECORDING\]/);
    await assert.rejects(page.evaluate(() => window.playground!.run()), {
      message: /PlaygroundError: \[COMPILE_FAILED\]/,
    });
  });

  test('编译器启动失败后可以重试', async (t) => {
    const page = await openShare(t, { source: '<template>Ready</template>' });

    await assert.rejects(page.evaluate(async () => {
      const Worker = window.Worker;

      window.Worker = new Proxy(Worker, {
        construct() {
          throw new DOMException('Worker unavailable', 'SecurityError');
        },
      });
      try {
        await window.playground!.run();
      } finally {
        window.Worker = Worker;
      }
    }), /\[COMPILE_FAILED\]/);
    assert.deepEqual(await page.evaluate(() => window.playground!.run()), [version, version]);
  });

  test('录制失败时保留面板异常，页面和外部调用方均可识别错误码', async (t) => {
    const page = await openShare(t, { source: '<template>Ready</template>' });
    const failure = await page.evaluate(() => {
      try {
        window.playground!.startRecording(1);
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.cause instanceof Error)) {
          throw error;
        }
        return {
          cause: error.cause.message,
          code: error.code,
          message: error.message,
          name: error.name,
        };
      }
    });

    assert.ok(failure);
    assert.equal(failure.name, 'PlaygroundError');
    assert.equal(failure.code, 'PANEL_FAILED');
    assert.equal(failure.message, '[PANEL_FAILED] ' + failure.cause);
    await assert.rejects(page.evaluate(() => window.playground!.stopRecording()), {
      message: /PlaygroundError: \[PANEL_FAILED\]/,
    });
  });

  test('等待预览时拒绝并发运行，超过等待期限后报告预览超时', async (t) => {
    const page = await openShare(t, { source: '<template>Ready</template>' });
    await page.clock.install();
    const script = '**/vendor/**/tdesign.min.js';
    // 挂起资源请求，使预览在推进时钟前持续等待加载
    await page.route(script, () => undefined);
    const loading = page.waitForRequest(script);
    const run = () => page.evaluate(() => window.playground!.run());
    const pending = assert.rejects(run(), /\[PANEL_TIMEOUT\]/);
    await loading;
    await assert.rejects(run(), /\[BUSY\]/);
    await assert.rejects(page.evaluate(() => window.playground!.load({
      framework: 'vue-next',
      source: '<template>Next</template>',
    })), /\[BUSY\]/);
    await page.clock.fastForward(120_000);
    await pending;
  });

  test('预览资源已加载但组件未在期限内挂载时报告预览超时', async (t) => {
    const page = await openShare(t, {
      source: '<template><b>Pending</b></template><script setup>await new Promise(() => {})</script>',
    });

    await page.clock.install();
    const pending = assert.rejects(page.evaluate(() => window.playground!.run()), /\[PANEL_TIMEOUT\]/);
    await page.locator('iframe').first().waitFor();
    await page.clock.fastForward(11_000);
    await pending;
  });

  test('加载失败后重新运行等待新预览', async (t) => {
    const page = await openShare(t, { source: '<template>Ready</template>' });
    await page.route('**/vendor/**/tdesign.min.js', route => route.fulfill({ status: 503 }), { times: 1 });
    const run = () => page.evaluate(() => window.playground!.run());
    await assert.rejects(run(), /\[PANEL_FAILED\]/);
    assert.deepEqual(await run(), [version, version]);
  });

  test('操作无法通过面板端口传输时中止回放并恢复独立操作', async (t) => {
    const page = await openShare(t, { source: '<template><input type="checkbox"></template>' });
    await page.evaluate(() => window.playground!.run());
    await assert.rejects(page.evaluate(() => window.playground!.replay({
      enabled: true,
      primaryId: 2,
      steps: [{
        action: new Proxy({
          target: null,
          type: 'focus',
          visible: false,
        } as const, {}),
        delay: 0,
      }],
    })), /\[PANEL_FAILED\]/);

    const first = page.frameLocator('iframe').first().getByRole('checkbox');
    const second = page.frameLocator('iframe').last().getByRole('checkbox');
    await first.check();
    assert.equal(await second.isChecked(), false);
    await second.check();
    assert.equal(await first.isChecked(), true);
  });

  test('结束录制时保留最后一次滚动并拒绝并发结束请求', async (t) => {
    const page = await openShare(t, {
      source: '<template><div id="box" style="height:40px;overflow:auto"><div style="height:400px">Scroll</div></div></template>',
    });

    await page.evaluate(() => window.playground!.run());
    await page.evaluate(() => window.playground!.startRecording(2));
    const box = page.frameLocator('iframe').nth(1).locator('#box');

    await box.evaluate((el) => {
      el.scrollTop = 80;
    });
    const { conflict, recording } = await page.evaluate(async () => {
      const pending = window.playground!.stopRecording();
      const conflict = await window.playground!.stopRecording().catch((error: unknown) => {
        if (!(error instanceof Error && 'code' in error)) throw error;
        return error.code;
      });

      return {
        conflict,
        recording: await pending,
      };
    });

    assert.equal(conflict, 'BUSY');
    const last = recording.steps.at(-1)?.action;
    assert.equal(last?.type, 'scroll');
    assert.equal(last.top, 80);
  });

  test('窄屏切换面板后仍能结束录制并保留已采集的操作', async (t) => {
    const page = await openShare(t, { source: '<template><button>Click</button></template>' });

    await page.setViewportSize({
      height: 844,
      width: 390,
    });
    await page.evaluate(() => window.playground!.run());
    await page.evaluate(() => window.playground!.startRecording(1));
    const panel = page.locator('iframe').first();
    await panel.contentFrame().getByRole('button').click();
    await page.getByRole('button', {
      exact: true,
      name: '面板 02',
    }).click();
    await panel.waitForFunction(frame => frame.getBoundingClientRect().right <= 0);

    const recording = await page.evaluate(() => window.playground!.stopRecording());
    assert.equal(recording.steps.filter(step => step.action.type === 'click').length, 1);
  });

  test('开启对比时等待最后一步回放后的画面差异', async (t) => {
    const recording: Recording = {
      enabled: false,
      primaryId: 1,
      steps: [{
        action: {
          button: 0,
          buttons: 0,
          detail: 1,
          target: {
            path: [{
              count: 1,
              index: 0,
              tag: 'button',
            }],
            scope: 'demo',
          },
          type: 'click',
          x: 0.5,
          y: 0.5,
        },
        // 留出首次采样时间，使回放前已有两侧一致的对比结果
        delay: 1200,
      }],
    };
    const page = await openShare(t, {
      recording,
      source: '<template><button @click="n++">{{ n }}</button></template><script setup>import { ref } from "vue"; const n = ref(0)</script>',
      visualDiff: true,
    });

    await page.evaluate(() => window.playground!.run(true, true));
    assert.ok(await page.getByText(/画面差异/).isVisible());
  });
});
