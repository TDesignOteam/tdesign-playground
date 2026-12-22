import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';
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

function shareHash(snapshot) {
  return '#share=2.' + gzipSync(JSON.stringify(snapshot)).toString('base64url');
}

function readShare(url) {
  const payload = new URL(url).hash.slice('#share=2.'.length);
  return JSON.parse(gunzipSync(Buffer.from(payload, 'base64url')));
}

async function confirmRecording(page) {
  await page.locator('.t-dialog').getByText('开始录制').click();
  await page.getByText('结束录制', { exact: true }).waitFor();
}

async function example(t, syncEnabled = false, extensions) {
  const snapshot = {
    framework: 'vue-next',
    panels: [1, 2].map(id => ({ id, version: '1.21.1', extensions })),
    primaryId: 1, syncEnabled, theme: 'light', visualDiff: false,
    source: `<template>
      <button @click="n++">Plus</button>
      <select v-model="freq"><option>80</option><option>280</option></select>
      <output data-diff="计数">{{n}}-{{freq}}</output>
    </template>
    <script setup>import {ref} from 'vue';const n=ref(0),freq=ref('80')</script>
    <style>button{color:red}@media(max-width:490px){button{color:blue}}</style>`,
  };
  const page = await workspace(t, shareHash(snapshot));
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

test('品牌链接返回无参数首页，保留确认前的草稿和分享数据', async (t) => {
  const page = await workspace(t, '?framework=vue-next&from=test');
  const home = page.locator('.workspace-header__brand');
  const text = label => page.getByText(label, { exact: true });
  await page.getByText('画面暂无差异').waitFor();
  await home.click();
  await page.waitForURL(server.resolvedUrls.local[0]);
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('edited-source');
  await home.click();
  await text('复制分享链接').waitFor();
  await text('取消').click();
  await page.locator('.t-dialog').waitFor({ state: 'hidden' });
  assert.match(await page.locator('.cm-content').innerText(), /edited-source/);
  await home.click();
  await Promise.all([page.waitForEvent('domcontentloaded'), text('确认返回').click()]);
  await page.getByText('画面暂无差异').waitFor();
  assert.doesNotMatch(await page.locator('.cm-content').innerText(), /edited-source/);
  const hash = shareHash({ framework: 'vue-next', source: '<template>shared</template>', primaryId: 1,
    panels: [{ id: 1, version: '1.21.1' }], syncEnabled: false, theme: 'light', visualDiff: false });
  const url = server.resolvedUrls.local[0] + '?framework=react' + hash;
  await page.goto(url);
  await text('运行示例').waitFor();
  await home.click();
  await text('取消').click();
  assert.equal(page.url(), url);
  await home.click();
  await text('确认返回').click();
  await page.waitForURL(server.resolvedUrls.local[0]);
});

test('仅导入候选依赖时切换框架无需确认，返回首页会保护各框架的列表', async (t) => {
  const page = await workspace(t, '?framework=vue-next');
  const home = page.locator('.workspace-header__brand');
  const warning = page.getByText('各框架的导入列表也会清空', { exact: false });
  await page.getByText('画面暂无差异').waitFor();
  await page.locator('.version-select .t-select').last().click();
  await page.locator('.version-select__package-input:visible').fill('@tdesign-vue-next/chat@0.7.0');
  await page.getByRole('button', { name: '导入', exact: true }).click();
  await page.getByText('0.7.0', { exact: true }).first().waitFor();
  await page.keyboard.press('Escape');
  await home.click();
  await warning.waitFor();
  await page.getByText('取消', { exact: true }).click();
  await warning.waitFor({ state: 'hidden' });
  await page.locator('.workspace-header__framework-field .t-select').click();
  await page.locator('.t-select-option:visible').filter({ hasText: 'React' }).click();
  await page.waitForURL('**/?framework=react');
  await page.getByText('画面暂无差异').waitFor();
  await home.click();
  await warning.waitFor();
  await page.getByText('确认返回').click();
  await page.waitForURL(server.resolvedUrls.local[0]);
});

test('每次进入带录制的分享页提示一次，不自动运行', async (t) => {
  const action = { type: 'click', button: 0, buttons: 0, detail: 1, x: 0.5, y: 0.5, target: 'background' };
  const snapshot = {
    framework: 'vue-next', source: '<template>shared</template>', panels: [{ id: 1, version: '1.21.1' }],
    primaryId: 1, syncEnabled: false, theme: 'light', visualDiff: false,
    recording: { enabled: false, primaryId: 1, steps: [{ delay: 10, action }] },
  };
  const page = await workspace(t, shareHash(snapshot));
  const tip = page.getByText('此示例包含操作录制');
  await tip.waitFor();
  assert.equal(await page.locator('iframe').count(), 0);
  await page.getByText('知道了').click();
  await tip.waitFor({ state: 'hidden' });
  await page.reload();
  await tip.waitFor();
  await page.locator('.comparison-toolbar').click({ position: { x: 4, y: 4 } });
  await tip.waitFor({ state: 'hidden' });
  await page.goto(server.resolvedUrls.local[0] + shareHash({ ...snapshot, source: '<template>another</template>' }));
  await tip.waitFor();
  assert.equal(await page.locator('iframe').count(), 0);
  await page.getByText('运行并复现', { exact: true }).click();
  await page.getByText('一键复现', { exact: true }).waitFor();
  await tip.waitFor({ state: 'hidden' });
});

async function resizePreviews(page) {
  const separator = page.getByTitle('拖动调整预览宽度，双击恢复等宽');
  const { x, y, width } = await separator.boundingBox();
  await page.mouse.move(x + width / 2, y + 70);
  await page.mouse.down();
  await page.mouse.move(x + 145, y + 70, { steps: 12 });
  await page.mouse.up();
}

test('拖动后手动结果失效，自动对比识别媒体查询，恢复等宽后清除标记', async (t) => {
  const page = await example(t);
  const compare = page.getByLabel('对比当前画面');
  const equal = page.getByText('画面暂无差异');
  await compare.click();
  await equal.waitFor();
  await resizePreviews(page);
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

test('同步复现后按开关标记画面，计数相同仍能发现按钮的样式差异', async (t) => {
  const page = await example(t, true);
  const text = label => page.getByText(label, { exact: true });
  const toggle = page.getByLabel('自动标记差异');
  const left = page.frameLocator('iframe').first();
  const right = page.frameLocator('iframe').last();
  const marks = left.locator('playground-visual-diff div');
  const replay = text('一键复现');

  await resizePreviews(page);
  await toggle.click();
  await text('开始录制').click();
  await confirmRecording(page);
  const brand = page.locator('.workspace-header__brand');
  assert.equal(await brand.getAttribute('href'), null);
  await left.getByText('Plus').click();
  await right.getByText('1-80').waitFor();
  await text('结束录制').click();
  await replay.waitFor();
  assert.equal(await brand.getAttribute('href'), '/');
  assert.equal(await text('此示例包含操作录制').count(), 0);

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
  await page.getByLabel('对比当前画面').click();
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
  const equal = text('画面暂无差异');
  await page.getByLabel('自动标记差异').click();
  await text('开始录制').click();
  await confirmRecording(page);
  await left.getByText('Plus').click();
  await difference.waitFor();
  await mark.waitFor();
  // 留出稳定采样后的可见时间，确保复现时第二步尚未执行。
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

test('超过四个面板时提示分享上限，删除多余面板后可再次分享', async (t) => {
  const page = await example(t);
  const add = page.getByText('添加面板', { exact: true });
  const share = page.getByRole('button', { name: '分享', exact: true });
  await add.click();
  await add.click();
  assert.ok(await share.isEnabled());
  assert.ok(await share.evaluate(el => el.matches('.t-button--theme-primary.t-button--variant-base')));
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
    const page = await example(t, sync, ['@tdesign-vue-next/chat@latest']);
    assert.equal(await page.locator('.comparison-toolbar .t-select').count(), 0);
    await page.getByText('开始录制', { exact: true }).click();
    await confirmRecording(page);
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
    const saved = readShare(url);
    assert.deepEqual(saved.panels.map(panel => panel.extensions), sync ? [[], []] : [['@tdesign-vue-next/chat@latest'], []]);
    await link.locator('img').evaluate(img => img.decode());
    await page.getByText('包含录制操作及普通输入内容').click();
    await page.waitForFunction(old => globalThis.document.querySelector('.share-dialog__badge a')?.href !== old, url);
    assert.match(await page.locator('.t-dialog textarea').inputValue(), /^\[!\[Open in TDesign Playground\]/);
    await page.getByText('包含录制操作及普通输入内容').click();
    await page.waitForFunction(original => globalThis.document.querySelector('.share-dialog__badge a')?.href === original, url);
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

test('无效链接提供恢复入口，不运行默认示例', async (t) => {
  const page = await workspace(t, '?pr=123');
  await page.getByText(/仅凭 PR 编号/).waitFor();
  for (const [hash, message] of [['#share=2.abc', /分享数据损坏/], [shareHash({}), /缺少运行框架/]]) {
    await page.goto(server.resolvedUrls.local[0] + '?framework=react' + hash);
    await page.getByText(message).waitFor();
    assert.equal(page.frames().length, 1);
    assert.equal(await page.locator('.cm-content').count(), 0);
  }
  await page.getByText('打开默认工作区').click();
  await page.getByText('画面暂无差异').waitFor();
});

test('快照决定框架，latest 失败不阻塞固定版本，重试成功后分享实际版本', async (t) => {
  const page = await workspace(t, '?pr=123');
  let attempts = 0;
  await page.route('https://registry.npmjs.org/tdesign-react', route => ++attempts === 1
    ? route.fulfill({ status: 503 })
    : route.fulfill({ json: { versions: { '1.19.0': {} }, 'dist-tags': { latest: '1.19.0' } } }));
  const hash = shareHash({
    framework: 'react', source: 'export default function Demo(){return <div>Ready</div>}',
    panels: [{ id: 1, version: '1.19.0' }, { id: 2, version: 'latest' }],
    primaryId: 1, syncEnabled: true, theme: 'light', visualDiff: false,
  });
  await page.goto(server.resolvedUrls.local[0] + '?framework=vue&pr=42' + hash);
  await page.getByText('Demo.tsx').waitFor();
  await page.getByText('运行示例', { exact: true }).click();
  await page.locator('[data-preview-id="2"]').getByText(/无法解析 latest/).waitFor();
  await page.frameLocator('iframe').first().getByText('Ready').waitFor();
  await page.getByText('重试', { exact: true }).click();
  await page.frameLocator('[data-preview-id="2"] iframe').getByText('Ready').waitFor();
  await page.getByText('分享', { exact: true }).click();
  const url = new URL(await page.locator('.t-dialog textarea').inputValue());
  assert.equal(url.search, '');
  const data = readShare(url);
  assert.equal(data.framework, 'react');
  assert.deepEqual(data.panels.map(panel => panel.version), ['1.19.0', '1.19.0']);
});

test('次面板查询中或失败时仍能独立回放主面板，整体分享和对比保持禁用', async (t) => {
  const page = await workspace(t, '?pr=123');
  const request = Promise.withResolvers();
  await page.route('https://registry.npmjs.org/tdesign-react', async route => {
    await request.promise;
    await route.fulfill({ status: 503 });
  });
  const anchor = { by: 'text', value: 'Run', tag: 'button', count: 1, index: 0 };
  const action = { type: 'click', button: 0, buttons: 0, detail: 1, x: 0.5, y: 0.5, target: { scope: 'demo', path: [], anchor } };
  const hash = shareHash({
    framework: 'react', source: 'export default function Demo(){return <button onClick={e=>e.currentTarget.textContent="Done"}>Run</button>}',
    panels: [{ id: 1, version: '1.19.0' }, { id: 2, version: 'latest' }],
    primaryId: 1, syncEnabled: false, theme: 'light', visualDiff: false,
    recording: { enabled: false, primaryId: 1, steps: [{ delay: 0, action }] },
  });
  await page.goto(server.resolvedUrls.local[0] + hash);
  await page.getByText('正在解析最新版本').waitFor();
  await page.getByText('运行并复现', { exact: true }).click();
  const done = page.frameLocator('[data-preview-id="1"] iframe').getByText('Done');
  await done.waitFor();
  const replay = page.getByText('一键复现', { exact: true });
  await replay.waitFor();
  assert.equal(await page.getByText('面板不可用').count(), 0);
  request.resolve();
  await page.getByText(/无法解析 latest/).waitFor();
  await page.getByText('面板不可用').waitFor();
  await replay.click();
  await done.waitFor();
  await replay.waitFor();
  assert.ok(await page.getByRole('button', { name: '分享', exact: true }).isDisabled());
  assert.ok(await page.getByLabel('对比当前画面').isDisabled());
  await page.getByText('重新录制', { exact: true }).click();
  await page.getByText(/将重置已就绪的面板 01。/).waitFor();
  await confirmRecording(page);
  await page.frameLocator('iframe').first().getByText('Run').click();
  await done.waitFor();
  await page.getByText('结束录制', { exact: true }).click();
  await page.getByText(/已保存 .* 个操作事件/).waitFor();
  await page.getByText(/无法解析 latest/).waitFor();
});

test('分享页还原源码不会加载预览包，主动运行后异常仅影响对应面板', async (t) => {
  const page = await workspace(t, '?pr=123');
  const requests = [];
  await page.route(/^https:\/\/esm\.sh\//, (route) => {
    const url = route.request().url();
    requests.push(url);
    if (url.includes('package.json')) return route.fulfill({ json: { name: 'tdesign-react', version: '1.19.0' } });
    if (url.includes('.css')) return route.fulfill({ contentType: 'text/css', body: 'body{}' });
    return route.fulfill({ contentType: 'application/javascript', body: 'throw new Error("预览包异常" + "x".repeat(5000))' });
  });
  const hash = shareHash({
    framework: 'react', source: 'export default () => <div>Shared</div>',
    panels: [{ id: 1, version: 'https://pkg.pr.new/Tencent/tdesign-react/tdesign-react@abcdef1' }, { id: 2, version: '1.19.0' }],
    primaryId: 1, syncEnabled: true, theme: 'light', visualDiff: false,
  });
  await page.goto(server.resolvedUrls.local[0] + hash);
  await page.locator('.editor-panel__bar--header .t-icon-refresh').click();
  await page.locator('.cm-content').getByText(/打开 Demo/).first().waitFor();
  const run = page.getByText('运行示例', { exact: true });
  assert.ok(await run.isVisible());
  assert.deepEqual(requests, []);
  assert.equal(page.frames().length, 1);
  await run.click();
  const error = page.locator('[data-preview-id="1"] pre');
  assert.match(await error.innerText(), /预览包异常/);
  assert.ok((await error.innerText()).length <= 4096);
  assert.equal(requests.length, 3);
  await page.frameLocator('[data-preview-id="2"] iframe').getByText('打开 Demo').click();
  assert.equal(page.frames().length, 2);
});

test('沙盒隔离主页面与存储，阻止网络和追加脚本，忽略全局状态消息', async (t) => {
  const hash = shareHash({
    framework: 'react', panels: [{ id: 1, version: '1.19.0' }],
    primaryId: 1, syncEnabled: false, theme: 'light', visualDiff: false,
    source: `
      const checks = [() => parent.document, () => localStorage, () => document.cookie];
      const isolated = checks.every(read => {
        try { read(); return false } catch (error) { return error.name === 'SecurityError' }
      });
      parent.postMessage({channel:'playground-preview', type:'error', data:'invalid'}, '*');
      export default () => <button onClick={async e => {
        const button = e.currentTarget;
        const script = document.createElement('script');
        script.src = URL.createObjectURL(new Blob(['document.title = "unexpected"'], {type:'text/javascript'}));
        const blocked = new Promise(resolve => { script.onerror = () => resolve(true); script.onload = () => resolve(false) });
        document.head.append(script);
        const offline = await fetch('/badge.svg').then(() => false, () => true);
        if (offline && await blocked && !window.open('about:blank')) button.textContent = 'Blocked';
      }}>{isolated ? 'Isolated' : 'Failed'}</button>`,
  });
  const page = await workspace(t, hash);
  await page.getByText('运行示例', { exact: true }).click();
  const frame = page.frameLocator('iframe');
  await frame.getByText('Isolated').click();
  await frame.getByText('Blocked').waitFor();
  assert.equal(await page.locator('iframe').getAttribute('sandbox'), 'allow-scripts');

  await frame.locator('body').evaluate(() => {
    globalThis.dispatchEvent(new ErrorEvent('error', { error: Object.create(null) }));
    globalThis.dispatchEvent(new ErrorEvent('error', { message: '重复异常' }));
  });
  await page.getByText('预览运行失败。', { exact: true }).waitFor();
  assert.equal(await page.locator('iframe').count(), 0);
});

test('编译超时后释放失去响应的 Worker，重新运行可恢复', async (t) => {
  const page = await workspace(t, shareHash({
    framework: 'react', panels: [{ id: 1, version: '1.19.0' }], source: 'export default () => <div>Recovered</div>',
    primaryId: 1, syncEnabled: false, theme: 'light', visualDiff: false,
  }));
  await page.clock.install();
  await page.route(/compiler\.worker-/, route => route.fulfill({ contentType: 'application/javascript', body: '/* idle */' }), { times: 1 });
  const started = page.waitForEvent('worker');
  await page.getByText('运行示例', { exact: true }).click();
  const worker = await started;
  const closed = worker.waitForEvent('close');
  await page.clock.fastForward(31_000);
  await closed;
  await page.getByText(/编译超时/).first().waitFor();
  await page.getByText('重新运行', { exact: true }).click();
  await page.frameLocator('iframe').getByText('Recovered').waitFor();
});

test('独立录制跨面板操作，用修改后的源码和版本复现并分享', async (t) => {
  const page = await example(t);
  await page.route('https://registry.npmjs.org/tdesign-vue-next', route => route.fulfill({ json: { versions: { '1.21.1': {} } } }));
  await page.route(/^https:\/\/cdn\.jsdelivr\.net\/npm\/tdesign-vue-next@1\.21\.0\//, route => {
    const file = new URL(route.request().url()).pathname.split('/').pop();
    return route.fulfill({ path: 'dist/vendor/tdesign-vue-next@1.21.1/dist/' + file });
  });
  const text = label => page.getByText(label, { exact: true });
  const left = page.frameLocator('iframe').first();
  const right = page.frameLocator('iframe').last();
  const select = page.locator('.version-select .t-select').last();
  await text('开始录制').click();
  await confirmRecording(page);
  await right.getByText('Plus').click();
  await left.getByText('Plus').click();
  await right.getByText('Plus').click();
  await right.getByText('2-80').waitFor();
  await select.click();
  await page.locator('.version-select__package-input:visible').fill('tdesign-vue-next@1.21.0');
  await page.getByRole('button', { name: '导入', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('<template><button @click="n+=3">Plus</button><output>{{n}}-new</output></template><script setup>import {ref} from "vue";const n=ref(0)</script>');
  await right.getByText('2-80').waitFor();
  await text('结束录制').click();
  await select.click();
  await page.locator('.t-select-option:visible').filter({ hasText: '1.21.0' }).first().click();
  await right.getByText('0-80').waitFor();
  const check = async () => {
    await text('运行并复现').click();
    await left.getByText('3-new').waitFor();
    await right.getByText('6-new').waitFor();
    await text('一键复现').waitFor();
  };
  await check();
  await text('分享').click();
  const url = await page.locator('.t-dialog textarea').inputValue();
  const saved = readShare(url);
  assert.deepEqual(saved.panels.map(panel => panel.version), ['1.21.1', '1.21.0']);
  assert.deepEqual(saved.recording.steps.filter(step => step.action.type === 'click').map(step => step.panelId), [2, 1, 2]);
  await page.goto('about:blank');
  await page.goto(url);
  await text('分享').click();
  await text('包含录制操作及普通输入内容').waitFor();
  assert.equal(await page.locator('iframe').count(), 0);
  await page.keyboard.press('Escape');
  await page.locator('.t-dialog').waitFor({ state: 'hidden' });
  await check();
});

test('未运行草稿只分享当前配置，保留本地操作并可直接删除', async (t) => {
  const chat = '@tdesign-vue-next/chat@latest';
  const page = await example(t, false, [chat]);
  const text = label => page.getByText(label, { exact: true });
  await text('开始录制').click();
  await page.getByText(/自动记录每一步所在的面板/).waitFor();
  await confirmRecording(page);
  await page.frameLocator('iframe').first().getByText('Plus').click();
  await page.frameLocator('iframe').first().getByText('1-80').waitFor();
  await text('结束录制').click();
  await text('一键复现').waitFor();
  const draft = '<script setup>import { Chat } from "@tdesign-vue-next/chat"</script><template><Chat /></template>';
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(draft);
  await text('分享').click();
  await page.getByText(/本次仅分享源码和配置。当前源码尚未运行/).waitFor();
  const url = await page.locator('.t-dialog textarea').inputValue();
  const saved = readShare(url);
  assert.equal(saved.source.trimEnd(), draft);
  assert.equal(saved.recording, undefined);
  assert.deepEqual(saved.panels[0].extensions, [chat]);
  await page.keyboard.press('Escape');
  await text('运行并复现').waitFor();
  await page.getByLabel('录制详情').click();
  await text('独立复现 · 面板 01').waitFor();
  await text('删除录制').click();
  await text('运行并复现').waitFor({ state: 'detached' });
});

test('隐藏首、中、尾面板只保留可见面板之间的分隔条，恢复后保留预览状态', async (t) => {
  const page = await example(t);
  const card = id => page.locator(`[data-preview-id="${id}"]`);
  const hidden = page.locator('.preview-grid__hidden');
  const separators = page.locator('.preview-grid__group [data-separator]');
  const second = card(2).frameLocator('iframe');
  await second.getByText('Plus').click();
  await second.getByText('1-80').waitFor();
  await page.getByText('添加面板', { exact: true }).click();
  await card(3).frameLocator('iframe').getByText('Plus').waitFor();

  async function hide(id, visible) {
    await card(id).getByLabel('更多面板操作').click();
    const action = page.getByText('隐藏面板', { exact: true });
    await action.click();
    await action.waitFor({ state: 'hidden' });
    await page.getByText(`恢复面板 0${id}`).waitFor();
    assert.equal(await separators.count(), visible.length - 1);
    const bar = await hidden.boundingBox();
    const first = await card(visible[0]).boundingBox();
    const last = await card(visible.at(-1)).boundingBox();
    assert.ok(Math.abs(bar.x - first.x) < 1);
    assert.ok(Math.abs(bar.x + bar.width - last.x - last.width) < 1);
    assert.equal(first.y - bar.y - bar.height, 8);
  }

  for (const id of [1, 2, 3]) {
    await hide(id, [1, 2, 3].filter(value => value !== id));
    if (id === 2) {
      const { x, y, width } = await separators.boundingBox();
      await page.mouse.move(x + width / 2, y + 70);
      await page.mouse.down();
      await page.mouse.move(x + 80, y + 70, { steps: 8 });
      assert.ok((await separators.boundingBox()).x > x + 50);
      await page.mouse.move(x - 80, y + 70, { steps: 12 });
      await page.mouse.up();
      assert.ok((await separators.boundingBox()).x < x - 50);
      assert.equal(await separators.count(), 1);
    }
    await page.getByText(`恢复面板 0${id}`).click();
    await hidden.waitFor({ state: 'hidden' });
    assert.equal(await separators.count(), 2);
  }
  await hide(1, [2, 3]);
  await hide(3, [2]);
  await page.setViewportSize({ width: 340, height: 860 });
  await page.waitForFunction(() => {
    const grid = globalThis.document.querySelector('.preview-grid__scroll');
    return grid.clientWidth < 340 && grid.scrollWidth === grid.clientWidth;
  });
  await page.setViewportSize({ width: 1600, height: 940 });
  await page.getByText('全部恢复', { exact: true }).click();
  await hidden.waitFor({ state: 'hidden' });
  assert.equal(await separators.count(), 2);
  await second.getByText('1-80').waitFor();
});

test('源码横向滚动时右侧始终保留 12px 空白', async (t) => {
  const page = await example(t);
  const scroller = page.locator('.cm-scroller');
  const offsets = await scroller.evaluate((el) => {
    const edge = el.closest('.editor-panel').getBoundingClientRect().right - 1;
    const max = el.scrollWidth - el.clientWidth;
    return [0, max / 2, max].map((x) => {
      el.scrollLeft = x;
      return [el.scrollLeft, edge - el.getBoundingClientRect().right];
    });
  });
  assert.ok(offsets[0][0] < offsets[1][0] && offsets[1][0] < offsets[2][0]);
  assert.deepEqual(offsets.map(([, gap]) => gap), [12, 12, 12]);
});

test('同步与分享回放平滑移动蓝点，普通轨迹不向示例派发 mousemove', async (t) => {
  const page = await workspace(t, shareHash({
    framework: 'vue-next', primaryId: 1, syncEnabled: true, theme: 'light', visualDiff: true,
    panels: [1, 2].map(id => ({ id, version: '1.21.1' })),
    source: `<template><button data-sync-id="move" style="width:300px;height:100px" @mousemove="moves++" @click="clicked=true">
      {{ clicked ? '完成' : '开始' }}-{{ moves }}
    </button><output style="display:block;width:120px;height:80px">{{ moves }}</output></template>
    <script setup>import { ref } from 'vue'; const clicked=ref(false), moves=ref(0)</script>`,
  }));
  const text = label => page.getByText(label, { exact: true });
  const follower = page.frameLocator('iframe').last();
  const pointer = follower.locator('.playground-replay-pointer');
  await text('运行示例').click();
  await follower.getByText('开始-0').waitFor();
  await resizePreviews(page);
  await text('开始录制').click();
  await confirmRecording(page);
  const { x, y } = await page.frameLocator('iframe').first().locator('button').boundingBox();
  await page.mouse.move(x + 15, y + 40);
  await page.mouse.move(x + 270, y + 40, { steps: 45 });
  await pointer.waitFor();
  const widths = await page.locator('iframe').evaluateAll(frames => frames.map(frame => frame.clientWidth));
  assert.ok(Math.abs(widths[0] - widths[1]) > 100);
  const frame = await page.locator('iframe').last().elementHandle().then(el => el.contentFrame());
  await frame.waitForFunction(() => {
    const dot = globalThis.document.querySelector('.playground-replay-pointer')?.getBoundingClientRect();
    const button = globalThis.document.querySelector('button').getBoundingClientRect();
    return dot && Math.abs(dot.left + dot.width / 2 - button.left - 270) < 2;
  });
  await page.mouse.click(x + 270, y + 40);
  await follower.getByText('完成-0').waitFor();

  // 左侧计数随真实鼠标变化，右侧保持 0。文字不同也应落在相同的元素内。
  const output = page.frameLocator('iframe').first().locator('output');
  assert.notEqual(await output.innerText(), await follower.locator('output').innerText());
  const box = await output.boundingBox();
  await page.mouse.move(box.x + 30, box.y + 60);
  await frame.waitForFunction(() => {
    const dot = globalThis.document.querySelector('.playground-replay-pointer')?.getBoundingClientRect();
    const rect = globalThis.document.querySelector('output').getBoundingClientRect();
    return dot && Math.abs(dot.left + dot.width / 2 - rect.left - 30) < 2
      && Math.abs(dot.top + dot.height / 2 - rect.top - 60) < 2;
  });
  await text('结束录制').click();
  await text('一键复现').waitFor();
  await text('分享').click();
  await text('Markdown 徽章').click();
  const link = await page.locator('.share-dialog__badge a').getAttribute('href');
  const { trail, steps } = readShare(link).recording;
  assert.ok(trail.length > 3 && trail.length < 46);
  assert.ok(steps.every(step => step.action.type !== 'pointer'));
  await page.goto(link);
  await text('运行并复现').click();
  await pointer.waitFor();
  const replay = await page.locator('iframe').last().elementHandle().then(el => el.contentFrame());
  await replay.waitForFunction(() => {
    const x = globalThis.document.querySelector('.playground-replay-pointer')?.getBoundingClientRect().left;
    return x > 80 && x < 250;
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
  // 两侧均就绪后再发送首次悬停，避免同步监听尚未生效。
  await page.getByRole('button', { name: '开始录制', disabled: false }).waitFor();
  // 模拟另一版本新增一个同类按钮。
  await button.evaluate(el => {
    const extra = el.ownerDocument.createElement('button');
    extra.textContent = '其他操作';
    el.before(extra);
  });
  await left.getByText('Plus').hover();
  await right.locator('button[data-playground-hover]').filter({ hasText: 'Plus' }).waitFor();
  await pointer.waitFor();
  await right.locator('output').evaluate(el => el.remove());
  await left.locator('output').hover();
  await pointer.waitFor({ state: 'detached', timeout: 600 });
  await left.getByText('Plus').hover();
  await pointer.waitFor();
});
