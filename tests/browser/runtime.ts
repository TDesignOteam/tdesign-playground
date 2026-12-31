import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { example, runVue, shareHash, workspace } from './helpers/workspace';

describe('runtime', () => {
  test('沙盒隔离主页面与存储，阻止网络和追加脚本，忽略全局状态消息', async (t) => {
    const hash = shareHash({
      framework: 'react',
      panels: [{
        id: 1,
        version: '1.19.1',
      }],
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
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
    assert.equal((await page.locator('iframe').getAttribute('sandbox'))!, 'allow-scripts allow-forms');

    await frame.locator('body').evaluate(() => {
      globalThis.dispatchEvent(new ErrorEvent('error', { error: Object.create(null) }));
      globalThis.dispatchEvent(new ErrorEvent('error', { message: '重复异常' }));
    });
    await page.getByText('预览运行失败。', { exact: true }).waitFor();
    assert.equal(await page.locator('iframe').count(), 0);
  });

  test('各面板独立显示和关闭同一警告，按内容去重且不影响交互同步', async (t) => {
    const page = await example(t, true);
    const button = page.locator('iframe').first().contentFrame().getByRole('button');
    const primary = page.locator('[data-preview-id="1"]');
    const follower = page.locator('[data-preview-id="2"]');
    const warning = primary.getByText('首次通知', { exact: true });
    const peerWarning = follower.getByText('首次通知', { exact: true });
    const logs: string[] = [];

    page.on('console', (message) => {
      if (message.type() === 'warning') logs.push(message.text());
    });

    function notify(message: string, panel = primary) {
      return panel.locator('iframe').contentFrame().locator('body').evaluate((_, message) => {
        globalThis.dispatchEvent(new ErrorEvent('error', { message }));
      }, message);
    }

    const viewport = await button.evaluate(() => globalThis.innerHeight);
    await notify('首次通知');
    await warning.waitFor();
    assert.equal(await button.evaluate(() => globalThis.innerHeight), viewport);
    await notify('首次通知', follower);
    await peerWarning.waitFor();
    await primary.locator('.t-alert__close').click();
    await warning.waitFor({ state: 'hidden' });
    assert.ok(await peerWarning.isVisible());

    await notify('另一条通知');
    await page.getByText('另一条通知', { exact: true }).waitFor();
    await notify('首次通知');
    await button.click();
    await page.locator('iframe').last().contentFrame().getByText('1-80').waitFor();
    assert.equal(await warning.count(), 0);
    assert.deepEqual(logs, ['首次通知', '首次通知', '另一条通知']);

    await button.evaluate(() => {
      globalThis.dispatchEvent(new ErrorEvent('error', {
        error: new Error('首次通知'),
        message: '首次通知',
      }));
    });
    await page.getByText('Error: 首次通知', { exact: true }).waitFor();
    assert.equal(await page.locator('iframe').count(), 1);
  });

  test('脚本抛出空值时仍根据源码位置识别异常', async (t) => {
    const page = await example(t);

    await page.locator('iframe').first().contentFrame().getByRole('button').evaluate(() => {
      globalThis.dispatchEvent(new ErrorEvent('error', {
        error: null,
        lineno: 1,
        message: 'Uncaught null',
      }));
    });
    await page.getByText('Uncaught null', { exact: true }).waitFor();
    assert.equal(await page.locator('iframe').count(), 1);
  });

  test('沙盒示例的同名类不受主页面样式和预览工具类影响', async (t) => {
    const page = await runVue(t, `<template>
    <div class="hidden fixed blur shadow">示例</div>
    </template>
    <style>.hidden { color: #123456 }</style>`, { visualDiff: false }, async (page) => {
      await page.addStyleTag({ content: '.hidden { color: red !important; display: none !important }' });
    });
    const sample = page.locator('iframe').first().contentFrame().getByText('示例', { exact: true });
    const styles = await sample.evaluate((node) => {
      const { color, display, position, filter, boxShadow } = globalThis.getComputedStyle(node);

      return {
        color,
        display,
        position,
        filter,
        boxShadow,
      };
    });

    assert.deepEqual(styles, {
      color: 'rgb(18, 52, 86)',
      display: 'block',
      position: 'static',
      filter: 'none',
      boxShadow: 'none',
    });
  });

  test('React 同步循环超时后卸载预览，保留源码并允许重新运行', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'react',
      panels: [{
        id: 1,
        version: '1.19.1',
      }],
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
      source: `const end = performance.now() + 3500;
      while (performance.now() < end) {}
      export default () => <div>slow</div>`,
    }));

    await page.getByText('运行示例', { exact: true }).click();
    await page.getByText(/示例循环执行超时/).first().waitFor();
    assert.equal(await page.locator('iframe').count(), 0);
    const editor = page.locator('.cm-content');
    assert.match(await editor.innerText(), /3500/);
    await editor.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText('export default () => <div>Recovered</div>');
    await page.getByText('重新运行', { exact: true }).click();
    await page.frameLocator('iframe').getByText('Recovered').waitFor();
  });

  test('挂载后失联先提示，恢复时撤销提示，手动停止仅卸载当前面板', async (t) => {
    const page = await runVue(t, '<template><div>alive</div></template>', { visualDiff: false }, async (page) => {
      await page.clock.install();
      // 使用可控制应答时机的预览，避免阻塞浏览器中共用线程的面板
      await page.route('**/preview.html', route => route.fulfill({
        contentType: 'text/html',
        body: `<body><script>
        addEventListener('message', event => {
          const port = event.ports[0];
          if (!port) return;
          port.onmessage = ({data}) => {
            if (data === 'ping') document.body.textContent = 'pending';
          };
          window.respond = () => {
            document.body.textContent = 'ready';
            port.postMessage('pong');
          };
          document.body.textContent = 'watching';
          port.postMessage({type: 'ready'});
        });
      </script></body>`,
      }), { times: 1 });
    });

    await page.locator('iframe').nth(1).waitFor();
    const frames = page.frames().slice(1);
    await Promise.all(frames.map(frame => frame.getByText(/watching|pending|alive/).waitFor()));
    const stalled = await frames[0].getByText('alive').count() ? frames[1] : frames[0];
    const warning = page.getByText('停止预览', { exact: true });
    await page.clock.fastForward(1500);
    await stalled.getByText('pending').waitFor();
    // 后台标签页可能暂停调度，恢复前台后应重新检测
    await page.evaluate(() => {
      Object.defineProperty(globalThis.document, 'hidden', {
        configurable: true,
        value: true,
      });
      globalThis.document.dispatchEvent(new globalThis.Event('visibilitychange'));
    });
    await page.clock.fastForward(20_000);
    assert.equal(await warning.count(), 0);
    await page.evaluate(() => {
      Reflect.deleteProperty(globalThis.document, 'hidden');
      globalThis.document.dispatchEvent(new globalThis.Event('visibilitychange'));
    });
    await page.clock.runFor(1500);
    await page.clock.fastForward(8000);
    assert.equal(await warning.count(), 0);
    await page.clock.fastForward(3100);
    await warning.waitFor();
    await stalled.evaluate(() => globalThis.respond());
    await warning.waitFor({ state: 'hidden' });
    await page.clock.fastForward(1500);
    await stalled.getByText('pending').waitFor();
    await page.clock.fastForward(10_100);
    await warning.click();
    await page.frameLocator('iframe').getByText('alive').waitFor();
    assert.equal(await page.locator('iframe').count(), 1);
  });

  test('深层内容暂停画布测量，缩减内容后恢复，预览始终可以交互', async (t) => {
    const page = await runVue(t, `<template><button @click="n++">click {{ n }}</button></template>
    <script setup>import {ref} from 'vue';const n = ref(0)</script>`, { panels: [{
      id: 1,
      version: '1.21.1',
    }] });
    const button = page.frameLocator('iframe').getByRole('button');
    await button.waitFor();
    const frame = page.frames()[1];

    await frame.evaluate(() => {
      const root = globalThis.document.getElementById('root');
      const shifted = globalThis.document.createElement('div');
      shifted.style.cssText = 'margin-left:-100px;width:150px;height:10px';
      root!.append(shifted);
    });
    const expanded = () => globalThis.document.getElementById('preview-canvas')!.style.paddingInline !== '';
    await frame.waitForFunction(expanded);
    await frame.evaluate(() => {
      let node = globalThis.document.getElementById('root');

      for (let n = 0; n < 60; n++) {
        node = node!.appendChild(globalThis.document.createElement('div'));
      }
    });
    await frame.waitForFunction(() => !globalThis.document.getElementById('preview-canvas')!.style.paddingInline);
    await button.click();
    await page.frameLocator('iframe').getByText('click 1').waitFor();
    await frame.evaluate(() => globalThis.document.getElementById('root')!.lastElementChild!.remove());
    await frame.waitForFunction(expanded);
  });

  test('模板编译失败时保留上次预览，修正源码后双面板恢复交互', async (t) => {
    const page = await runVue(t, '<template><span>Original</span></template>');
    const panels = [0, 1].map(index => page.frameLocator('iframe').nth(index));

    for (const panel of panels) {
      await panel.getByText('Original').waitFor();
    }

    async function rerun(source: string) {
      await page.locator('.cm-content').click();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.insertText(source);
      await page.getByText('重新运行', { exact: true }).click();
    }

    await rerun('<template><span></template>');
    const error = page.getByText('预览仍显示上次运行结果');
    await error.waitFor();
    for (const panel of panels) {
      assert.ok(await panel.getByText('Original').isVisible());
    }

    await rerun('<script setup>import { ref } from "vue"; const n = ref(0)</script><template><button @click="n++">Count {{ n }}</button></template>');
    await error.waitFor({ state: 'hidden' });
    for (const panel of panels) {
      await panel.getByRole('button', { name: 'Count 0' }).click();
      await panel.getByText('Count 1').waitFor();
    }
  });

  test('编译超时后释放失去响应的 Worker，重新运行可恢复', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'react',
      panels: [{
        id: 1,
        version: '1.19.1',
      }],
      source: 'export default () => <div>Recovered</div>',
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
    }));

    await page.clock.install();
    await page.route(/\/worker-[^/]+\.js$/, route => route.fulfill({
      contentType: 'application/javascript',
      body: '/* idle */',
    }), { times: 1 });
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
});
