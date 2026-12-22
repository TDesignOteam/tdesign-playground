import assert from 'node:assert/strict';
import test from 'node:test';

import { shareHash, workspace, runVue } from './helpers/workspace.mjs';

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

test('Vue 3 异步组件超时后提示未响应，禁止录制空白画面', async (t) => {
  const page = await workspace(t, shareHash({
    framework: 'vue-next',
    panels: [{ id: 1, version: '1.21.1' }],
    primaryId: 1, syncEnabled: false, theme: 'light', visualDiff: true,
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
