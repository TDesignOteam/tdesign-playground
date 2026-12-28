import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { routeVue27 } from './helpers/runtime';
import { runVue, shareHash, workspace } from './helpers/workspace';

describe('vue', () => {
  test('两个 Vue 版本保留嵌套循环、标签和单语句循环的行为', async (t) => {
    for (const [framework, version] of [['vue', '1.17.1'], ['vue-next', '1.21.1']] as const) {
      const page = await runVue(t, `<template><div>total {{ total }}</div></template>
      <script>
        let __checkLoop_1 = 0
        outer: for (const n of [1,2,3]) {
          for (let i=0; i<3; i++) {
            if (i === 1) continue outer
            __checkLoop_1 += n
          }
        }
        do __checkLoop_1++; while (__checkLoop_1 < 7)
        export default { data() { return { total: __checkLoop_1 } } }
      </script>`, {
        framework,
        panels: [{
          id: 1,
          version,
        }],
        visualDiff: false,
      });

      await page.frameLocator('iframe').getByText('total 7').waitFor();
    }
  });

  test('Vue 3 异步 setup 在内容就绪后才允许录制，拒绝时报告错误', async (t) => {
    const page = await runVue(t, `<template><b>{{n}}</b></template>
    <script setup>const n = await new Promise(resolve => { window.finish = () => resolve(42) })</script>`, { syncEnabled: true });

    await page.waitForFunction(() => globalThis.document.querySelectorAll('iframe').length === 2);
    for (const frame of page.frames().slice(1)) {
      await frame.waitForFunction(() => typeof globalThis.finish === 'function');
      assert.ok(await page.getByText('开始录制', { exact: true }).isDisabled());
      await frame.evaluate(() => globalThis.finish());
      await frame.getByText('42').waitFor();
    }

    await page.getByText('暂无差异', { exact: true }).waitFor();
    assert.ok(await page.getByText('开始录制', { exact: true }).isEnabled());

    const failed = await runVue(t, `<template><div>Never</div></template>
    <script setup>await Promise.reject(new Error('Async failed'))</script>`);

    await failed.getByText(/Async failed/).first().waitFor();
    await failed.getByText('面板不可用').waitFor();
    assert.equal(await failed.getByText('暂无差异', { exact: true }).count(), 0);
  });

  test('Vue 2.7 编译 script setup 并隔离不支持该语法的面板', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'vue',
      panels: [{
        id: 1,
        version: '1.17.1',
      }, {
        id: 2,
        version: '1.17.1-naruto',
        runtimeVersion: '2.7.16',
      }],
      primaryId: 2,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
      source: `<template><Button @click="count++">{{label}}:{{count}}</Button></template>
<script setup lang="ts">
import { ref } from 'vue';
import { Button } from 'tdesign-vue';
const { label } = withDefaults(defineProps<{label?: string}>(), {label: 'Count'});
const count = ref<number>(0);
</script>`,
    }));

    await routeVue27(page);
    await page.getByText('运行示例', { exact: true }).click();
    await page.locator('[data-preview-id="1"]').getByText(/script setup 需要 Vue 2.7/).waitFor();
    const frame = page.locator('[data-preview-id="2"]').frameLocator('iframe');
    await frame.getByRole('button', { name: 'Count:0' }).click();
    await frame.getByRole('button', { name: 'Count:1' }).waitFor();
  });

  test('Vue 3 异步组件超时后提示未响应，禁止录制空白画面', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'vue-next',
      panels: [{
        id: 1,
        version: '1.21.1',
      }],
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: true,
      source: '<template><b>Never</b></template><script setup>await new Promise(() => {})</script>',
    }));

    await page.clock.install();
    await page.getByText('运行示例', { exact: true }).click();
    await page.locator('iframe').waitFor();
    await page.clock.fastForward(11_000);
    await page.getByText(/预览未响应/).waitFor();
    assert.ok(await page.getByText('开始录制', { exact: true }).isDisabled());
    assert.equal(await page.locator('iframe').count(), 0);
  });
});
