import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

let browser;
let server;

before(async () => {
  server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 4173 } });
  browser = await chromium.launch({ channel: 'chrome' });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

async function workspace(t, query) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 940 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  page.setDefaultTimeout(8000);
  await page.goto(server.resolvedUrls.local[0] + query);
  return page;
}

// 使用旧版未压缩链接，避免测试和应用共用编码逻辑
async function example(t, syncEnabled = false) {
  const snapshot = {
    panels: [1, 2].map(id => ({ id, version: '1.21.1' })),
    primaryId: 1, syncEnabled, theme: 'light', visualDiff: false,
    source: `<template>
      <button @click="n++">Plus</button>
      <select v-model="freq"><option>80</option><option>280</option></select>
      <output data-diff="计数">{{n}}-{{freq}}</output>
    </template>
    <script setup>import {ref} from 'vue';const n=ref(0),freq=ref('80')</script>
    <style>button{color:red}@media(max-width:490px){button{color:blue}}</style>`,
  };
  const page = await workspace(t, '?framework=vue-next#share=1.' + Buffer.from(JSON.stringify(snapshot)).toString('base64url'));
  const run = page.getByText('运行示例', { exact: true });
  await run.waitFor();
  assert.equal(page.frames().length, 1);
  await run.click();
  await page.frameLocator('iframe').last().getByText('0-80').waitFor();
  return page;
}

for (const framework of ['vue-next', 'vue', 'react']) {
  test(framework + ' 默认双面板可用', async (t) => {
    const page = await workspace(t, '?framework=' + framework);
    await page.getByText('画面暂无差异').waitFor();
    assert.equal(page.frames().length, 3);
  });
}

test('拖动后手动结果失效，自动对比识别媒体查询，恢复等宽后清除标记', async (t) => {
  const page = await example(t);
  const compare = page.getByLabel('对比当前画面');
  const equal = page.getByText('画面暂无差异');
  const separator = page.getByTitle('拖动调整预览宽度，双击恢复等宽');
  await compare.click();
  await equal.waitFor();
  const { x, y, width } = await separator.boundingBox();
  await page.mouse.move(x + width / 2, y + 70);
  await page.mouse.down();
  await page.mouse.move(x + 145, y + 70, { steps: 12 });
  await page.mouse.up();
  await page.getByText('画面已变更，待对比').waitFor();
  await page.getByLabel('自动标记差异').click();
  await page.getByText('画面差异 1').waitFor();
  const mark = page.frameLocator('iframe').first().locator('playground-visual-diff div').first();
  await mark.waitFor();
  for (const width of [1280, 900, 390, 1600]) {
    await page.setViewportSize({ width, height: 940 });
    await page.waitForFunction(() => !/等待画面稳定|对比中/.test(globalThis.document.querySelector('.comparison-toolbar__summary').textContent));
    await page.getByText('统一宽度后对比').waitFor();
    const bar = page.locator('.comparison-toolbar__bar');
    assert.ok(await bar.evaluate(el => {
      const boxes = Array.from(el.children, item => item.getBoundingClientRect());
      return el.scrollWidth <= el.clientWidth + 1 && boxes.every((a, i) => boxes.slice(i + 1).every(b =>
        a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left));
    }), '工具栏溢出或重叠 ' + width);
  }
  await page.getByText('统一宽度后对比').click();
  await equal.waitFor();
  assert.equal(await page.getByText('统一宽度后对比').count(), 0);
  await mark.waitFor({ state: 'detached' });
});

test('超过四个面板时提示分享上限，删除多余面板后可再次分享', async (t) => {
  const page = await example(t);
  const add = page.getByText('添加面板', { exact: true });
  const share = page.getByRole('button', { name: '分享', exact: true });
  await add.click();
  await add.click();
  assert.ok(await share.isEnabled());
  await add.click();
  assert.ok(await share.isDisabled());
  await share.hover();
  await page.getByText('当前有 5 个面板，最多可分享 4 个面板。').waitFor();
  await page.getByLabel('更多面板操作').last().click();
  await page.getByText('删除面板', { exact: true }).click();
  await share.click();
  assert.match(await page.locator('.t-dialog textarea').inputValue(), /#share=/);
});

for (const sync of [true, false]) {
  test((sync ? '同步' : '单面板') + '录制选择操作，分享保留模式和 Markdown 页签', async (t) => {
    const page = await example(t, sync);
    if (!sync) {
      await page.locator('.comparison-toolbar__primary').click();
      await page.locator('.t-select-option:visible').last().click();
    }
    const start = page.getByRole('button', { name: '开始录制' });
    await start.click();
    await page.locator('.t-dialog').getByText('开始录制').click();
    await page.getByText('结束录制', { exact: true }).waitFor();
    await page.locator('.comparison-toolbar__time').waitFor();
    const panel = page.frameLocator('iframe').nth(sync ? 0 : 1);
    await panel.getByText('Plus').click();
    await panel.locator('select').press('2');
    const check = async () => {
      await page.frameLocator('iframe').last().getByText('1-280').waitFor();
      await page.frameLocator('iframe').first().getByText(sync ? '1-280' : '0-80').waitFor();
    };
    await check();
    await page.getByText('结束录制', { exact: true }).click();
    await page.getByText('一键复现', { exact: true }).waitFor();
    await page.getByText('分享', { exact: true }).click();
    await page.getByText('Markdown 徽章', { exact: true }).click();
    const link = page.locator('.share-dialog__badge a');
    const url = await link.getAttribute('href');
    await link.locator('img').evaluate(img => img.decode());
    await page.getByText('包含录制操作及普通输入内容').click();
    await page.waitForFunction(old => globalThis.document.querySelector('.share-dialog__badge a')?.href !== old, url);
    assert.match(await page.locator('.t-dialog textarea').inputValue(), /^\[!\[Open in TDesign Playground\]/);
    await page.getByText('包含录制操作及普通输入内容').click();
    await page.keyboard.press('Escape');
    await page.locator('.t-dialog').waitFor({ state: 'hidden' });
    await page.goto(url);
    await page.getByText('运行并复现', { exact: true }).click();
    await check();
    await page.getByText('一键复现', { exact: true }).waitFor();
  });
}

test('隐藏主面板后提示切换，恢复面板不重置主面板，缺失徽章时显示普通链接', async (t) => {
  const page = await example(t, true);
  await page.getByLabel('更多面板操作').first().click();
  await page.getByText('隐藏面板', { exact: true }).click();
  await page.getByText('主面板已切换到 02').waitFor();
  await page.getByText('恢复面板 01').click();
  await page.locator('[data-preview-id="2"] .version-card__title').filter({ hasText: '主面板' }).waitFor();
  await page.route('**/badge.svg', route => route.fulfill({ status: 404 }));
  await page.getByText('分享', { exact: true }).click();
  await page.getByText('Markdown', { exact: true }).click();
  assert.match(await page.locator('.t-dialog textarea').inputValue(), /^\[Open in Playground\]\(http/);
});
