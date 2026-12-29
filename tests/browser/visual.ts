import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { confirmRecording, example, resizePreviews, runVue, shareHash, workspace } from './helpers/workspace';

import type { Page } from 'playwright-core';

async function trackComparison(page: Page) {
  await page.evaluate(() => {
    const send = globalThis.MessagePort.prototype.postMessage;
    globalThis.comparisonMessages = [];
    globalThis.MessagePort.prototype.postMessage = function (message, ...args) {
      if (message?.type === 'visual-sample' || message?.type === 'visual-highlight') {
        globalThis.comparisonMessages.push({
          type: message.type,
          id: message.id,
        });
      }
      return Reflect.apply(send, this, [message, ...args]);
    };
  });
}

describe('visual', () => {
  test('同步点击预览空白时不采样，实际改变画面时后台更新', async (t) => {
    const page = await runVue(t, '<template><p>Color</p></template>', { syncEnabled: true }, trackComparison);
    const equal = page.getByText('暂无差异', { exact: true });
    await equal.waitFor();
    await page.evaluate(() => {
      globalThis.comparisonMessages.length = 0;
    });
    const { x, y, width, height } = (await page.locator('iframe').first().boundingBox())!;
    const clickBlank = () => page.mouse.click(x + width / 2, y + height / 2);
    await clickBlank();
    // 等过防抖和采样间隔，确认空白点击从未请求快照
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => globalThis.comparisonMessages.length), 0);
    assert.ok(await equal.isVisible());

    await page.locator('iframe').first().contentFrame().getByText('Color').evaluate((node) => {
      node.ownerDocument.addEventListener('click', () => {
        node.style.color = 'red';
      }, { once: true });
    });
    await clickBlank();
    await page.waitForFunction(() => globalThis.comparisonMessages.some(message => message.type === 'visual-sample'));
    assert.ok(await equal.isVisible());
    await page.getByText('画面差异 1').waitFor();
  });

  test('开启标记后自动识别媒体查询，恢复等宽后清除标记', async (t) => {
    const page = await example(t);
    const equal = page.getByText('暂无差异', { exact: true });
    await page.getByRole('switch', { name: '标记差异' }).click();
    await equal.waitFor();
    await resizePreviews(page);
    await page.getByText('画面差异 1').waitFor();
    const mark = page.locator('iframe').first().contentFrame().locator('playground-visual-diff div').first();
    await mark.waitFor();
    await page.getByText('统一宽度').click();
    await equal.waitFor();
    assert.equal(await page.getByText('统一宽度').count(), 0);
    await mark.waitFor({ state: 'detached' });
  });

  test('同步复现后按开关标记画面，计数相同仍能发现按钮的样式差异', async (t) => {
    const page = await example(t, true);
    const text = (label: string) => page.getByText(label, { exact: true });
    const toggle = page.getByRole('switch', { name: '标记差异' });
    const left = page.locator('iframe').first().contentFrame();
    const right = page.locator('iframe').last().contentFrame();
    const marks = left.locator('playground-visual-diff div');
    const replay = text('一键复现');
    await resizePreviews(page);
    await toggle.click();
    await text('开始录制').click();
    await confirmRecording(page);
    await left.getByText('Plus').click();
    await right.getByText('1-80').waitFor();
    await text('结束录制').click();

    async function play() {
      await replay.click();
      await text('停止复现').waitFor();
      await replay.waitFor();
      await left.getByText('1-80').waitFor();
      await right.getByText('1-80').waitFor();
    }

    await play();
    await text('画面差异 1').waitFor();
    await marks.first().waitFor();
    await toggle.click();
    await marks.first().waitFor({ state: 'detached' });
    assert.equal(await marks.count(), 0);
    assert.equal(await page.locator('.comparison-toolbar__summary').count(), 0);
    await toggle.click();
    await text('画面差异 1').waitFor();
    await marks.first().waitFor();
  });

  test('独立回放显示中间差异，两侧一致后清除标记', async (t) => {
    const action = {
      type: 'click',
      button: 0,
      buttons: 0,
      detail: 1,
      x: 0.5,
      y: 0.5,
      target: {
        scope: 'demo',
        path: [],
        anchor: {
          by: 'text',
          value: 'Plus',
          tag: 'button',
          count: 1,
          index: 0,
        },
      },
    };
    const page = await workspace(t, shareHash({
      framework: 'vue-next',
      panels: [1, 2].map(id => ({
        id,
        version: '1.21.1',
      })),
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: true,
      source: `<template><button @click="n++">Plus</button><output>{{n}}</output></template>
      <script setup>import {ref} from 'vue';const n=ref(0)</script>`,
      recording: {
        enabled: false,
        primaryId: 1,
        steps: [{
          action,
          delay: 0,
          panelId: 1,
        }, {
          action,
          delay: 1500,
          panelId: 2,
        }],
      },
    }));
    const left = page.locator('iframe').first().contentFrame();
    const right = page.locator('iframe').last().contentFrame();
    const mark = left.locator('playground-visual-diff div').first();
    await page.getByText('运行并复现', { exact: true }).click();
    await page.getByText('画面差异 1', { exact: true }).waitFor();
    await mark.waitFor();
    assert.ok(await page.getByText('复现中', { exact: true }).isVisible());
    await right.locator('output').getByText('1', { exact: true }).waitFor();
    await page.getByText('暂无差异', { exact: true }).waitFor();
    await mark.waitFor({ state: 'detached' });
    await page.getByText('一键复现', { exact: true }).waitFor();
  });

  test('移出采样时悬停的元素后，补充比较持久样式', async (t) => {
    const page = await runVue(t, `<template>
    <div style="padding:16px" :style="{background:on?'red':'white'}" @click="on=true">Switch</div>
    </template><script setup>import {ref} from 'vue';const on=ref(false)</script>`, {}, trackComparison);
    const equal = page.getByText('暂无差异', { exact: true });
    await equal.waitFor();
    const box = page.locator('iframe').first().contentFrame().getByText('Switch');

    await page.evaluate(() => {
      globalThis.comparisonMessages.length = 0;
    });
    await box.click();
    await page.waitForFunction(() => globalThis.comparisonMessages.some(message => message.type === 'visual-highlight' && message.id > 0));
    assert.ok(await equal.isVisible());
    const { x, y } = (await box.boundingBox())!;
    await page.mouse.move(x + 10, y + 180, { steps: 5 });
    await page.getByText('画面差异 1').waitFor();
  });

  test('切换主题后自动发现媒体查询的样式差异，关闭标记后清除结论', async (t) => {
    const page = await runVue(t, `<template><div class="tip">Theme</div></template>
    <style>@media(max-width:490px){html[theme-mode=dark] .tip{color:red}}</style>`);

    await page.getByText('暂无差异', { exact: true }).waitFor();
    await resizePreviews(page);
    await page.getByRole('button', { name: '统一宽度' }).waitFor();
    await page.getByText('暂无差异', { exact: true }).waitFor();
    await page.getByTitle('切换到深色主题').click();
    await page.getByText('画面差异 1').waitFor();
    await page.getByRole('switch', { name: '标记差异' }).click();
    await page.getByTitle('切换到浅色主题').click();
    assert.equal(await page.locator('.comparison-toolbar__summary').count(), 0);
  });

  test('样式过渡超过采样时限，结束后自动补采最终状态', async (t) => {
    const page = await runVue(t, `<template>
    <div @click="on=true">Switch</div>
    <p style="transition:color 30s linear" :style="{color:on?'red':'black'}">Color</p>
    </template><script setup>import {ref} from 'vue';const on=ref(false)</script>`);
    const equal = page.getByText('暂无差异', { exact: true });
    const left = page.locator('iframe').first().contentFrame();
    await equal.waitFor();
    await left.getByText('Switch').click();
    await page.getByText('画面未稳定，等待变化').waitFor();
    await left.getByText('Color').evaluate(node => node.getAnimations()[0].finish());
    await page.getByText('画面差异 1').waitFor();
  });
});
