import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { confirmRecording, example, resizePreviews, runVue, shareHash, workspace } from './helpers/workspace';

describe('sync', () => {
  test('同步与分享回放平滑移动蓝点，普通轨迹不向示例派发 mousemove', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'vue-next',
      primaryId: 1,
      syncEnabled: true,
      theme: 'light',
      visualDiff: true,
      panels: [1, 2].map(id => ({
        id,
        version: '1.21.1',
      })),
      source: `<template><button data-sync-id="move" style="width:300px;height:100px" @mousemove="moves++" @click="clicked=true">
      {{ clicked ? '完成' : '开始' }}-{{ moves }}
    </button><output style="display:block;width:120px;height:80px">{{ moves }}</output></template>
    <script setup>import { ref } from 'vue'; const clicked=ref(false), moves=ref(0)</script>`,
    }));
    const text = (label: string) => page.getByText(label, { exact: true });
    const follower = page.frameLocator('iframe').last();
    const pointer = follower.locator('.playground-replay-pointer');
    await text('运行示例').click();
    await follower.getByText('开始-0').waitFor();
    await resizePreviews(page);
    await text('开始录制').click();
    await confirmRecording(page);
    const { x, y } = (await page.frameLocator('iframe').first().locator('button').boundingBox())!;
    await page.mouse.move(x + 15, y + 40);
    await page.mouse.move(x + 270, y + 40, { steps: 45 });
    await pointer.waitFor();
    const widths = await page.locator('iframe').evaluateAll(frames => frames.map(frame => frame.clientWidth));
    assert.ok(Math.abs(widths[0] - widths[1]) > 100);
    const frame = await page.locator('iframe').last().elementHandle().then(el => el.contentFrame());

    await frame!.waitForFunction(() => {
      const dot = globalThis.document.querySelector<HTMLElement>('.playground-replay-pointer')?.getBoundingClientRect();
      const button = globalThis.document.querySelector<HTMLElement>('button')!.getBoundingClientRect();
      return dot && Math.abs(dot.left + dot.width / 2 - button.left - 270) < 2;
    });
    await page.mouse.click(x + 270, y + 40);
    await follower.getByText('完成-0').waitFor();

    // 左侧计数随真实鼠标变化，右侧保持 0。文字不同也应落在相同的元素内
    const output = page.frameLocator('iframe').first().locator('output');
    assert.notEqual(await output.innerText(), await follower.locator('output').innerText());
    const box = (await output.boundingBox())!;
    await page.mouse.move(box!.x + 30, box!.y + 60);
    await frame!.waitForFunction(() => {
      const dot = globalThis.document.querySelector<HTMLElement>('.playground-replay-pointer')?.getBoundingClientRect();
      const rect = globalThis.document.querySelector<HTMLElement>('output')!.getBoundingClientRect();

      return dot && Math.abs(dot.left + dot.width / 2 - rect.left - 30) < 2
        && Math.abs(dot.top + dot.height / 2 - rect.top - 60) < 2;
    });
    await text('结束录制').click();
    await text('一键复现').waitFor();
    assert.equal(await text('此示例包含操作录制').count(), 0);
    await text('分享').click();
    await text('Markdown 徽章').click();
    const link = (await page.locator('.share-dialog__badge a').getAttribute('href'))!;
    await page.goto(link);
    await text('运行并复现').click();
    await pointer.waitFor();
    const replay = await page.locator('iframe').last().elementHandle().then(el => el.contentFrame());

    await replay!.waitForFunction(() => {
      const x = globalThis.document.querySelector<HTMLElement>('.playground-replay-pointer')?.getBoundingClientRect().left;
      return x! > 80 && x! < 250;
    });
    await follower.getByText('完成-0').waitFor();
    await text('一键复现').waitFor();
    await pointer.waitFor({ state: 'detached' });
  });

  test('控件顺序变化时跟随同名按钮，目标缺失时不把相对坐标投到视口', async (t) => {
    const page = await example(t, true);
    const left = page.frameLocator('iframe').first();
    const right = page.frameLocator('iframe').last();
    const button = right.getByText('Plus');
    const pointer = right.locator('.playground-replay-pointer');
    await page.locator('.version-preview--locked').waitFor();
    await page.getByRole('button', {
      name: '开始录制',
      disabled: false,
    }).waitFor();
    // 模拟另一版本新增一个同类按钮
    await button.evaluate((el) => {
      const extra = el.ownerDocument.createElement('button');
      extra.textContent = '其它操作';
      el.before(extra);
    });
    await left.getByText('Plus').hover();
    await right.locator('button.playground-mirror-hover').filter({ hasText: 'Plus' }).waitFor();
    await pointer.waitFor();
    await right.locator('output').evaluate(el => el.remove());
    await left.locator('output').hover();
    await pointer.waitFor({
      state: 'detached',
      timeout: 600,
    });
    await left.getByText('Plus').hover();
    await pointer.waitFor();
  });

  test('树选择器按各面板的实际悬停位置显示选中项提示', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'react',
      primaryId: 1,
      syncEnabled: true,
      visualDiff: false,
      theme: 'light',
      panels: [1, 2].map(id => ({
        id,
        version: '1.19.1',
      })),
      source: `import { TreeSelect, Tooltip } from 'tdesign-react';
      export default () => <TreeSelect filterable data={[{value:'a',label:'A'}]} defaultValue="a"
        valueDisplay={() => <Tooltip content="选中项提示"><button>选中项</button></Tooltip>} />`,
    }));

    await page.getByText('运行示例', { exact: true }).click();
    await page.locator('.version-preview--locked').waitFor();
    const left = page.frameLocator('iframe').first();
    const right = page.frameLocator('iframe').last();
    const selected = left.getByText('选中项', { exact: true });

    // 模拟两个版本中选中项对鼠标事件的不同处理
    await selected.evaluate((button: HTMLElement) => {
      button.style.pointerEvents = 'none';
    });
    await right.getByText('选中项', { exact: true }).evaluate((button) => {
      button.style.pointerEvents = 'auto';
    });
    const field = left.locator('input').first();
    const box = (await selected.boundingBox())!;
    const input = (await field.boundingBox())!;
    const moveToInput = () => page.mouse.move(input!.x + input!.width - 10, input!.y + input!.height / 2);
    await moveToInput();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    const tip = right.getByText('选中项提示', { exact: true });
    await tip.waitFor();
    assert.equal(await left.getByText('选中项提示', { exact: true }).isVisible(), false);
    await moveToInput();
    await tip.waitFor({ state: 'hidden' });
  });

  test('删除第三面板不取消第二面板等待中的点击', async (t) => {
    const page = await runVue(t, `<template>
      <button @click="show">Start</button>
      <button v-if="open" @click="n++">Add</button>
      <p>Count {{n}}</p>
    </template>
    <script setup>
    import {ref} from 'vue'
    const n = ref(0), open = ref(false)
    function show() {
      if (innerWidth > 460) open.value = true
      else window.release = () => { open.value = true }
    }
    </script>`, {
      panels: [1, 2, 3].map(id => ({
        id,
        version: '1.21.1',
      })),
      syncEnabled: true,
    });

    await page.getByText('暂无差异', { exact: true }).waitFor();
    await resizePreviews(page);
    await page.getByRole('button', { name: '统一宽度' }).waitFor();
    await page.getByText('暂无差异', { exact: true }).waitFor();
    const first = page.frameLocator('iframe').first();
    await first.getByText('Start').click();
    const second = await page.locator('[data-preview-id="2"] iframe').elementHandle().then(handle => handle.contentFrame());
    await second!.waitForFunction(() => typeof globalThis.release === 'function');
    await first.getByText('Add').click();
    await first.getByText('Count 1').waitFor();
    await page.getByTitle('更多面板操作').last().click();
    await page.getByText('删除面板', { exact: true }).click();
    await page.locator('[data-preview-id="3"]').waitFor({ state: 'detached' });
    await second!.evaluate(() => globalThis.release());
    await second!.getByText('Count 1').waitFor();
    await first.getByText('Add').click();
    await second!.getByText('Count 2').waitFor();
  });
});
