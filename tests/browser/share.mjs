import assert from 'node:assert/strict';
import test from 'node:test';

import { example, readShare, shareHash, workspace, workspaceUrl } from './helpers/workspace.mjs';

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
  await page.getByTitle('更多面板操作').last().click();
  await page.getByText('删除面板', { exact: true }).click();
  await share.click();
  assert.match(await page.locator('.t-dialog textarea').inputValue(), /#share=/);
});

test('早期 React 链接没有框架字段时正确还原且不自动运行', async (t) => {
  const hash = "#share=2.H4sIAAAAAAAAE21VT4vbRhT_Kq9ziGUqy-ssoVRrGYLTQy-lZJdcVksylp7tIeOZYWbkrlEEpdCmf-ixlx5KFlKSQ1sCvSRNoF9m7bCnfoWikVaWvdFBmnn_3-_9np0TIzOdIAkJWyipLdxHmlgfcsgMHltqEQqYarmAji41naNY1JY5nEjJLVM-nGjEY-SY2MbapmjYTPQar1gkUhgLKbUUIjjNYUl5hiF0Emk7PnA6QR5CZ_38xeblxfq3nx4OoAdjedKB4qzlP2XnY2MggkexAAiSzFi5eGhc9lBI6wW2V916TKjM9npKqkz1lsywCccuBJUW0wdlfsjLMABKMmFR93CJwpoQaGblUakqYvHIpcdz13aKU5pxC9NMJJZJAXeV8rpVmKrCUxR0wjH1waD9rDqfQdQg6k0pN9g9ankknCWPjXMYu-OO_UHXFQCg0WZagFeVPEzZEoxdcYzyHL5iqZ2HcHj7wAdF05SJWQi3D6AoRpU5QF4XBrduwdA5jvIKzmLYr-5FlciFdxNpnAGGDs_tHcCuFEYxSeaYPJ7I85i0lU6KaXSdtWgrpRjPqZhhlHsO8S5EoxZclTCwVM_QBnWkbitCv1XX5u-X629_v_z3r_Xzn2F8fNw00L_uoJGo0dXXP1y-_vPq4s37b96sn77d_HGx-eXVf-9-zasRFMO-ajtsmb3Nl3BqzBd04Vpv06_d_5Rxi7psZisrqR_l5bvVSc0nR8YyoNwJ43bkHjOK01WUe_XSQOHwytuIsil4H1XaJ0_grtZ0FTDjvp4Td7vX_BEZ50fbJstnl1nNxOsNL2lqUdgoJlfvnm2ePX3_4u36-1eX_3zXwHn5-seYgNVsNkMdxWQul6hjMtoNCDCcZNZKsS9uuFSryU2DNuw7K_whYyncHo2pspneZVl-0xqg4puxUn2ppaIzWq62V-3o_tMsqeclMqujuhN8DIMP-RTFvuwGLgC5m1LgOHvDftivgNnzG_brCe3I2yVsU1-vzLCfsqU7l3YF8YnSbEH16vOUhIc-MSuR1GtIQvdT5ZMlMxnl99h02ogUFcgNCU9zwlISDnyyRG2YFCQkg2DwaTAghV_pDvd0d4JPSHHmEzvHRfnXw9lsbknxP66W50aNBgAA";
  const page = await workspace(t, '?framework=vue');
  await page.evaluate(() => globalThis.localStorage.setItem('tdesign-playground-framework', 'vue'));
  await page.goto(workspaceUrl(hash));
  await page.getByText('Demo.tsx').waitFor();
  await page.getByText('运行示例', { exact: true }).waitFor();
  assert.equal(await page.locator('iframe').count(), 0);
  const editor = page.locator('.cm-content');
  assert.match(await editor.innerText(), /TreeSelect/);
  await page.getByText('分享', { exact: true }).click();
  const snapshot = readShare(await page.locator('.t-dialog textarea').inputValue());
  assert.equal(snapshot.framework, 'react');
  assert.deepEqual(snapshot.panels, [{ id: 1, version: '1.19.1' }, { id: 3, version: '1.15.7' }]);
  assert.equal(snapshot.primaryId, 3);
});

test('无效链接提供恢复入口，不运行默认示例', async (t) => {
  const page = await workspace(t, '?framework=vue-next?pr=1234');
  await page.getByText(/链接的参数分隔符有误/).waitFor();
  await page.goto(workspaceUrl('?framework=vue-next&pr=1234'));
  await page.getByText(/仅凭 PR 编号/).waitFor();
  await page.goto(workspaceUrl('?framework=react#share=2.abc'));
  await page.getByText(/分享数据损坏/).waitFor();
  assert.equal(await page.locator('iframe').count(), 0);
  await page.getByText('打开默认工作区').click();
  await page.getByText('暂无差异', { exact: true }).waitFor();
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
  await page.goto(workspaceUrl('?framework=vue&pr=42' + hash));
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
  await page.goto(workspaceUrl(hash));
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

test('非录制面板解析最新版本后，直接转发保留录制且不运行示例', async (t) => {
  const page = await workspace(t, '?pr=123');
  await page.route('https://registry.npmjs.org/tdesign-react', route => route.fulfill({
    json: { versions: { '1.19.0': {} }, 'dist-tags': { latest: '1.19.0' } },
  }));
  const action = { type: 'click', button: 0, buttons: 0, detail: 1, x: 0.5, y: 0.5, target: 'background' };
  const recording = { enabled: false, primaryId: 1, steps: [{ delay: 0, action }] };
  await page.goto(workspaceUrl(shareHash({
    framework: 'react', source: 'export default () => <div>Example</div>',
    panels: [{ id: 1, version: '1.19.0' }, { id: 2, version: 'latest' }],
    primaryId: 1, syncEnabled: false, theme: 'light', visualDiff: false, recording,
  })));
  await page.getByText('分享', { exact: true }).click();
  const data = readShare(await page.locator('.t-dialog textarea').inputValue());
  assert.equal(data.panels[1].version, '1.19.0');
  assert.deepEqual(data.recording, recording);
  assert.equal(await page.locator('iframe').count(), 0);
});

test('打开固定 PR 的分享链接可以回到原 PR，再次分享会保留编号', async (t) => {
  const panels = [{ id: 1, version: 'https://pkg.pr.new/tdesign-react@abcdef1', prNumber: 123456 }];
  const page = await workspace(t, shareHash({
    framework: 'react', source: 'export default () => <div>Shared</div>', panels,
    primaryId: 1, syncEnabled: false, theme: 'light', visualDiff: false,
  }));
  const pr = page.locator('[data-preview-dependencies]').getByRole('link', { name: 'PR #123456 · abcdef1' });
  assert.equal(await pr.getAttribute('href'), 'https://github.com/Tencent/tdesign-react/pull/123456');
  await page.getByRole('button', { name: '分享', exact: true }).click();
  assert.deepEqual(readShare(await page.locator('.t-dialog textarea').inputValue()).panels, panels);
});

test('默认固定实际加载的图标版本，可改为分享原配置', async (t) => {
  const page = await workspace(t, '?pr=123');
  const request = Promise.withResolvers();
  await page.route('https://registry.npmjs.org/tdesign-icons-react/latest', async (route) => {
    await request.promise;
    await route.fulfill({ json: { name: 'tdesign-icons-react', version: '0.6.12' } });
  });
  await page.route('https://cdn.jsdelivr.net/npm/tdesign-icons-react@0.6.12/dist/index.min.js', route => route.fulfill({
    contentType: 'application/javascript', body: "module.exports = { label: 'Ready' }",
  }));
  await page.goto(workspaceUrl(shareHash({
    framework: 'react', source: "import {label} from 'tdesign-icons-react';export default () => <div>{label}</div>",
    panels: [{ id: 1, version: '1.19.0' }],
    primaryId: 1, syncEnabled: false, theme: 'light', visualDiff: false,
  })));
  await page.getByText('运行示例', { exact: true }).click();
  const share = page.getByText('分享', { exact: true });
  const link = page.locator('.t-dialog textarea');
  const pin = page.getByText('固定实际运行版本');
  await share.click();
  await link.waitFor();
  request.resolve();
  await page.frameLocator('iframe').getByText('Ready').waitFor();
  // 已打开的弹窗沿用当时的配置，不能显示与链接不符的固定版本选项
  assert.equal(await pin.count(), 0);
  assert.equal(readShare(await link.inputValue()).panels[0].iconVersion, undefined);
  await page.keyboard.press('Escape');
  await page.locator('.t-dialog').waitFor({ state: 'hidden' });
  await share.click();
  const url = await link.inputValue();
  assert.equal(readShare(url).panels[0].iconVersion, '0.6.12');
  await pin.click();
  await page.waitForFunction(original => globalThis.document.querySelector('.t-dialog textarea').value !== original, url);
  assert.equal(readShare(await link.inputValue()).panels[0].iconVersion, undefined);
});
