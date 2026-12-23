import assert from 'node:assert/strict';
import test from 'node:test';

import { confirmRecording, example, resizePreviews, runVue } from './helpers/workspace.mjs';

async function trackComparison(page) {
  await page.evaluate(() => {
    const send = globalThis.MessagePort.prototype.postMessage;
    globalThis.comparisonMessages = [];
    globalThis.MessagePort.prototype.postMessage = function (message, ...args) {
      if (message?.type === 'visual-sample' || message?.type === 'visual-highlight') {
        globalThis.comparisonMessages.push({ type: message.type, id: message.id });
      }
      return send.call(this, message, ...args);
    };
  });
}

test('同步点击预览空白时不采样，实际改变画面时后台更新', async (t) => {
  const page = await runVue(t, '<template><p>Color</p></template>', { syncEnabled: true }, trackComparison);
  const equal = page.getByText('暂无差异', { exact: true });
  const compare = page.getByRole('button', { name: '对比画面', exact: true });
  await equal.waitFor();
  await page.evaluate(() => { globalThis.comparisonMessages.length = 0; });
  const { x, y, width, height } = await page.locator('iframe').first().boundingBox();
  const clickBlank = () => page.mouse.click(x + width / 2, y + height / 2);
  await clickBlank();
  // 等过防抖和采样间隔，确认空白点击从未请求快照
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => globalThis.comparisonMessages.length), 0);
  assert.ok(await equal.isVisible());
  assert.ok(await compare.isEnabled());

  await page.frameLocator('iframe').first().getByText('Color').evaluate((node) => {
    node.ownerDocument.addEventListener('click', () => { node.style.color = 'red'; }, { once: true });
  });
  await clickBlank();
  await page.waitForFunction(() => globalThis.comparisonMessages.some(message => message.type === 'visual-sample'));
  assert.ok(await equal.isVisible());
  assert.ok(await compare.isEnabled());
  await page.getByText('画面差异 1').waitFor();
});

test('拖动后手动结果失效，自动对比识别媒体查询，恢复等宽后清除标记', async (t) => {
  const page = await example(t);
  const compare = page.getByRole('button', { name: '对比画面', exact: true });
  const equal = page.getByText('暂无差异', { exact: true });
  await compare.click();
  await equal.waitFor();
  await resizePreviews(page);
  await page.getByText('画面已变更，待对比').waitFor();
  await page.getByRole('switch', { name: '自动标记差异' }).click();
  await page.getByText('画面差异 1').waitFor();
  const mark = page.frameLocator('iframe').first().locator('playground-visual-diff div').first();
  await mark.waitFor();
  await page.getByText('统一宽度后对比').click();
  await equal.waitFor();
  assert.equal(await page.getByText('统一宽度后对比').count(), 0);
  await mark.waitFor({ state: 'detached' });
});

test('同步复现后按开关标记画面，计数相同仍能发现按钮的样式差异', async (t) => {
  const page = await example(t, true);
  const text = label => page.getByText(label, { exact: true });
  const toggle = page.getByRole('switch', { name: '自动标记差异' });
  const left = page.frameLocator('iframe').first();
  const right = page.frameLocator('iframe').last();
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
  await play();
  assert.equal(await marks.count(), 0);
  assert.equal(await page.locator('.comparison-toolbar__summary').innerText(), '');
  await page.getByRole('button', { name: '对比画面', exact: true }).click();
  await text('画面差异 1').waitFor();
  await marks.first().waitFor();
});

test('独立录制与复现中显示中间差异，两侧计数追平后自动清除', async (t) => {
  const page = await example(t);
  const text = label => page.getByText(label, { exact: true });
  const left = page.frameLocator('iframe').first();
  const right = page.frameLocator('iframe').last();
  const mark = left.locator('playground-visual-diff div').first();
  const difference = text('画面差异 1');
  const equal = text('暂无差异');
  await page.getByRole('switch', { name: '自动标记差异' }).click();
  await text('开始录制').click();
  await confirmRecording(page);
  await left.getByText('Plus').click();
  await difference.waitFor();
  await mark.waitFor();
  // 留出稳定采样后的可见时间，确保复现时第二步尚未执行
  await page.waitForTimeout(900);
  await right.getByText('Plus').click();
  await equal.waitFor();
  await mark.waitFor({ state: 'detached' });
  await text('结束录制').click();

  await text('一键复现').click();
  await text('复现中').waitFor();
  await difference.waitFor();
  await mark.waitFor();
  assert.ok(await text('复现中').isVisible());
  await right.getByText('1-80').waitFor();
  await equal.waitFor();
  await mark.waitFor({ state: 'detached' });
  await text('一键复现').waitFor();
  assert.ok(await equal.isVisible());
});

test('移出采样时悬停的元素后，补充比较持久样式', async (t) => {
  const page = await runVue(t, `<template>
    <div style="padding:16px" :style="{background:on?'red':'white'}" @click="on=true">Switch</div>
    </template><script setup>import {ref} from 'vue';const on=ref(false)</script>`, {}, trackComparison);
  const equal = page.getByText('暂无差异', { exact: true });
  await equal.waitFor();
  const box = page.frameLocator('iframe').first().getByText('Switch');
  await page.evaluate(() => { globalThis.comparisonMessages.length = 0; });
  await box.click();
  await page.waitForFunction(() => globalThis.comparisonMessages.some(message => message.type === 'visual-highlight' && message.id > 0));
  assert.ok(await equal.isVisible());
  const { x, y } = await box.boundingBox();
  await page.mouse.move(x + 10, y + 180, { steps: 5 });
  await page.getByText('画面差异 1').waitFor();
});

test('切换主题后自动发现媒体查询的样式差异，手动模式清除过期结论', async (t) => {
  const page = await runVue(t, `<template><div class="tip">Theme</div></template>
    <style>@media(max-width:490px){html[theme-mode=dark] .tip{color:red}}</style>`);
  await page.getByText('暂无差异', { exact: true }).waitFor();
  await resizePreviews(page);
  await page.getByRole('button', { name: '统一宽度后对比' }).waitFor();
  await page.getByText('暂无差异', { exact: true }).waitFor();
  await page.getByTitle('切换到深色主题').click();
  await page.getByText('画面差异 1').waitFor();
  await page.getByRole('switch', { name: '自动标记差异' }).click();
  await page.getByRole('button', { name: '对比画面', exact: true }).click();
  await page.getByText('画面差异 1').waitFor();
  await page.getByTitle('切换到浅色主题').click();
  await page.getByText('画面已变更，待对比').waitFor();
});

test('样式过渡超过采样时限，结束后自动补采最终状态', async (t) => {
  const page = await runVue(t, `<template>
    <div @click="on=true">Switch</div>
    <p style="transition:color 30s linear" :style="{color:on?'red':'black'}">Color</p>
    </template><script setup>import {ref} from 'vue';const on=ref(false)</script>`);
  const equal = page.getByText('暂无差异', { exact: true });
  const left = page.frameLocator('iframe').first();
  await equal.waitFor();
  await left.getByText('Switch').click();
  await page.getByRole('button', { name: '对比画面', exact: true }).click();
  const loading = page.locator('.comparison-toolbar__status-icon .t-loading');
  await loading.waitFor();
  assert.ok(await page.getByText('对比中', { exact: true }).isVisible());
  await page.getByText('画面未稳定，请重试').waitFor();
  assert.ok(await loading.isHidden());
  await left.getByText('Color').evaluate(node => node.getAnimations()[0].finish());
  await page.getByText('画面差异 1').waitFor();
});

test('差异导航在全部和各序号间循环切换，保持工具栏宽度', async (t) => {
  const page = await runVue(t, `<template>
    <button @click="count = count ? 12 : 9">修改内容</button>
    <div style="display:grid;grid-template-columns:repeat(4,1fr)">
      <b v-for="n in 12" :key="n" :data-diff="'entry-'+n">{{n}}-{{n<=count?'B':'A'}}</b>
    </div>
    </template><script setup>import {ref} from 'vue';const count=ref(0)</script>`, {}, async (page) => {
    const desktop = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    const compare = page.getByRole('button', { name: '对比画面', exact: true });
    await compare.waitFor();
    assert.ok(await compare.isDisabled());
    assert.ok(await page.locator('.comparison-toolbar__status').isHidden());
    await page.setViewportSize(desktop);
  });
  await page.getByText('暂无差异', { exact: true }).waitFor();
  const change = page.frameLocator('iframe').first().getByRole('button', { name: '修改内容' });
  const previous = page.getByTitle('上一处', { exact: true });
  const next = page.getByTitle('下一处', { exact: true });
  const compare = page.getByRole('button', { name: '对比画面', exact: true });
  const counter = page.locator('.comparison-toolbar__count');
  const position = page.locator('.comparison-toolbar__position');
  const arrow = counter.locator('svg');
  const summary = page.locator('.comparison-toolbar__summary');
  const bounds = () => Promise.all([counter, arrow, summary, previous, position, next, compare].map(item => item.boundingBox()));

  await change.click();
  await page.getByText('画面差异 9', { exact: true }).waitFor();
  const initial = await bounds();
  for (const button of [previous, next]) {
    const { width, height } = await button.boundingBox();
    assert.equal(width, height);
  }
  await change.click();
  await page.getByText('画面差异 12', { exact: true }).waitFor();
  assert.deepEqual(await bounds(), initial);

  const total = counter.getByText('画面差异 12', { exact: true });

  async function assertPosition(expected) {
    assert.equal(await position.textContent(), expected);
    const center = await position.evaluate((element) => {
      const range = element.ownerDocument.createRange();
      range.selectNodeContents(element);
      const { x, width } = range.getBoundingClientRect();
      return x + width / 2;
    });
    const { x, width } = await position.boundingBox();
    assert.ok(Math.abs(center - (x + width / 2)) <= 0.5);
    await total.waitFor();
    assert.deepEqual(await bounds(), initial);
  }

  await assertPosition('全部');
  await next.click();
  await assertPosition('1');
  const totalValue = await counter.getByText('12', { exact: true }).boundingBox();
  assert.ok((await arrow.boundingBox()).x - totalValue.x - totalValue.width <= 16);
  await next.click();
  await assertPosition('2');
  await previous.click();
  await assertPosition('1');
  await previous.click();
  await assertPosition('全部');
  await previous.click();
  await assertPosition('12');

  await counter.click();
  const selected = page.locator('.comparison-toolbar__item--selected');
  await selected.waitFor();
  const title = await selected.locator('strong').boundingBox();
  assert.ok(title.x - (await selected.boundingBox()).x >= 16);
  await counter.click();

  await next.click();
  await assertPosition('全部');

  await page.setViewportSize({ width: 390, height: 844 });
  const markers = page.getByText('自动标记差异', { exact: true });
  assert.equal((await total.boundingBox()).x, (await markers.boundingBox()).x);
});
