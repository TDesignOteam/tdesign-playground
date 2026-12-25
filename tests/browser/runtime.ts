import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';

import { localRuntimeFiles } from '@playground/common';

import { readShare, runVue, shareHash, workspace, workspaceUrl } from './helpers/workspace';

import type { Page } from 'playwright-core';

const runtimeRequire = createRequire(new URL('../../packages/playground/package.json', import.meta.url));

async function routeVue27(page: Page) {
  const files = new Map(await Promise.all([
    ['vue@2.7.16/dist/vue.runtime.min.js', 'vue27/dist/vue.runtime.min.js'],
    ['tdesign-vue@1.17.1-naruto/dist/tdesign.min.js', 'tdesign-vue27/dist/tdesign.min.js'],
    ['tdesign-vue@1.17.1-naruto/dist/tdesign.min.css', 'tdesign-vue27/dist/tdesign.min.css'],
  ].map(async ([path, local]) => [path, await readFile(runtimeRequire.resolve(local), 'utf8')] as const)));

  await page.route('https://cdn.jsdelivr.net/npm/**', (route) => {
    const path = new URL(route.request().url()).pathname.slice('/npm/'.length);
    const body = files.get(path);
    if (body === undefined) return route.abort();
    return route.fulfill({ body, contentType: path.endsWith('.css') ? 'text/css' : 'application/javascript' });
  });
  await page.route('https://registry.npmjs.org/tdesign-vue', route => route.fulfill({
    json: { 'dist-tags': { latest: '1.17.1' }, versions: { '1.17.1': {}, '1.17.1-naruto': {} } },
  }));
}

async function assertBottomAlert(page: Page, theme: string) {
  const alert = page.locator('.version-preview > .t-alert--' + theme);
  const layout = await alert.evaluate(node => ({
    rounded: Number.parseFloat(globalThis.getComputedStyle(node).borderRadius) > 0,
    atBottom: Math.abs(node.getBoundingClientRect().bottom - node.parentElement!.getBoundingClientRect().bottom) < 1,
  }));

  assert.deepEqual(layout, { rounded: true, atBottom: true });
}

describe('runtime', () => {
  test('沙盒隔离主页面与存储，阻止网络和追加脚本，忽略全局状态消息', async (t) => {
    const hash = shareHash({
      framework: 'react',
      panels: [{ id: 1, version: '1.19.0' }],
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

  test('沙盒示例的同名类不受主页面样式和预览工具类影响', async (t) => {
    const page = await runVue(t, `<template>
    <div class="hidden fixed blur shadow">示例</div>
    </template>
    <style>.hidden { color: #123456 }</style>`, { visualDiff: false }, async (page) => {
      await page.addStyleTag({ content: '.hidden { color: red !important; display: none !important }' });
    });
    const sample = page.frameLocator('iframe').first().getByText('示例', { exact: true });
    const styles = await sample.evaluate((node) => {
      const { color, display, position, filter, boxShadow } = globalThis.getComputedStyle(node);
      return { color, display, position, filter, boxShadow };
    });

    assert.deepEqual(styles, { color: 'rgb(18, 52, 86)', display: 'block', position: 'static', filter: 'none', boxShadow: 'none' });
  });

  test('React 同步循环超时后卸载预览，保留源码并允许重新运行', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'react',
      panels: [{ id: 1, version: '1.19.0' }],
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
    await assertBottomAlert(page, 'error');
    assert.equal(await page.locator('iframe').count(), 0);
    const editor = page.locator('.cm-content');
    assert.match(await editor.innerText(), /3500/);
    await editor.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText('export default () => <div>Recovered</div>');
    await page.getByText('重新运行', { exact: true }).click();
    await page.frameLocator('iframe').getByText('Recovered').waitFor();
  });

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
      </script>`, { framework, panels: [{ id: 1, version }], visualDiff: false });

      await page.frameLocator('iframe').getByText('total 7').waitFor();
    }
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
      Object.defineProperty(globalThis.document, 'hidden', { configurable: true, value: true });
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
    await assertBottomAlert(page, 'warning');
    const desktop = page.viewportSize()!;
    await page.setViewportSize({ width: 390, height: 844 });
    await assertBottomAlert(page, 'warning');
    await page.setViewportSize(desktop);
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
    <script setup>import {ref} from 'vue';const n = ref(0)</script>`, { panels: [{ id: 1, version: '1.21.1' }] });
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

  test('编译超时后释放失去响应的 Worker，重新运行可恢复', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'react',
      panels: [{ id: 1, version: '1.19.0' }],
      source: 'export default () => <div>Recovered</div>',
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
    }));

    await page.clock.install();
    await page.route(/\/worker-[^/]+\.js$/, route => route.fulfill({ contentType: 'application/javascript', body: '/* idle */' }), { times: 1 });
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

  test('面板可切换运行时版本，按所选版本加载并保留到分享链接', async (t) => {
    const vendor = new URL('../../dist/vendor/', import.meta.url);
    const local = new Map<string, string>();

    for (const { file, name, packageName, version } of localRuntimeFiles('react')) {
      local.set(name, await readFile(new URL(`${packageName}@${version}/${file}`, vendor), 'utf8'));
    }

    const files: Record<string, string | undefined> = {
      'react.production.min.js': local.get('react'),
      'react-jsx-runtime.production.min.js': local.get('react/jsx-runtime'),
      'react-dom.production.min.js': local.get('react-dom'),
      'scheduler.production.min.js': local.get('scheduler'),
      'index.js': 'module.exports = Object.assign;',
    };

    const requested: string[] = [];
    const page = await workspace(t, shareHash({
      framework: 'react',
      panels: [1, 2].map(id => ({ id, version: '1.19.0' })),
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
      source: 'import { version } from \'react\'; import { createRoot } from \'react-dom/client\'; export default () => <div>R-{version}-{typeof createRoot}</div>',
    }));

    await page.route('https://registry.npmjs.org/react', route => route.fulfill({
      json: { versions: Object.fromEntries(['15.0.0', '16.13.1', '17.0.2', '18.3.1', '19.3.1'].map(version => [version, {}])) },
    }));
    await page.route(/^https:\/\/cdn\.jsdelivr\.net\/npm\//, (route) => {
      const path = decodeURIComponent(new URL(route.request().url()).pathname);
      requested.push(path);
      const [spec, ...rest] = path.slice('/npm/'.length).split('/');
      const ref = spec.slice(spec.lastIndexOf('@') + 1);
      const resolved = ({ '^0.20.2': '0.20.2', '^4.1.1': '4.1.1' } as Record<string, string>)[ref] ?? ref;
      const file = rest.join('/');
      const body = file === 'package.json'
        ? JSON.stringify({ dependencies: spec.startsWith('react@') ? { 'object-assign': '^4.1.1' } : { scheduler: '^0.20.2' } })
        : files[rest.at(-1)!];

      return route.fulfill({
        body,
        contentType: file === 'package.json' ? 'application/json' : 'application/javascript',
        headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'x-jsd-version', 'x-jsd-version': resolved },
      });
    });

    await page.getByText('运行示例', { exact: true }).click();
    const first = page.frameLocator('iframe').first();
    await first.getByText('R-18.3.1-function').waitFor();

    await page.locator('.version-select__runtime .t-select').first().click();
    const options = page.locator('.t-select-option:visible');
    await options.filter({ hasText: /^17\.0\.2$/ }).waitFor();
    const values = await options.allInnerTexts();
    assert.ok(values.includes('19.3.1'));
    assert.ok(!values.includes('15.0.0'));
    assert.ok(!values.includes('16.13.1'));

    const compiled = page.waitForResponse(response => decodeURIComponent(new URL(response.url()).pathname).endsWith('/react-dom@17.0.2/cjs/react-dom.production.min.js'));
    await options.filter({ hasText: /^17\.0\.2$/ }).click();
    await compiled;
    const link = page.locator('[data-preview-id="1"] a[href="https://www.npmjs.com/package/react/v/17.0.2"]');
    await link.waitFor();
    const [field, box] = await Promise.all([
      page.locator('[data-preview-id="1"] .version-select__runtime').boundingBox(),
      link.boundingBox(),
    ]);

    assert.ok(field && box);
    assert.ok(box.x >= field.x + field.width);
    assert.ok(Math.abs(box.y + box.height / 2 - field.y - field.height / 2) <= 1);
    const selectors = await Promise.all([
      page.locator('[data-preview-id="1"] .version-select__version .t-select').boundingBox(),
      page.locator('[data-preview-id="1"] .version-select__runtime .t-select').boundingBox(),
    ]);

    assert.ok(selectors[0] && selectors[1]);
    assert.equal(selectors[0].x, selectors[1].x);
    await first.getByText('R-18.3.1-function').waitFor();
    assert.equal(await page.locator('[data-preview-id="1"] [data-preview-dependencies]').count(), 0);
    assert.equal(await page.locator('[data-preview-id="2"] a[href="https://www.npmjs.com/package/react/v/18.3.1"]').count(), 1);

    for (const path of [
      '/npm/react-dom@17.0.2/package.json',
      '/npm/react@17.0.2/package.json',
      '/npm/react@17.0.2/cjs/react.production.min.js',
      '/npm/react@17.0.2/cjs/react-jsx-runtime.production.min.js',
      '/npm/react-dom@17.0.2/cjs/react-dom.production.min.js',
      '/npm/scheduler@^0.20.2/cjs/scheduler.production.min.js',
      '/npm/object-assign@^4.1.1/index.js',
    ]) {
      assert.ok(requested.includes(path), path);
    }

    await page.getByText('分享').click();
    const url = await page.locator('.t-dialog textarea').inputValue();
    const saved = readShare(url);
    assert.deepEqual(saved.panels, [{ id: 1, runtimeVersion: '17.0.2', version: '1.19.0' }, { id: 2, version: '1.19.0' }]);

    await page.goto(workspaceUrl(new URL(url).hash));
    await page.getByText('运行示例', { exact: true }).click();
    await page.locator('[data-preview-id="1"] a[href="https://www.npmjs.com/package/react/v/17.0.2"]').waitFor();
    await page.frameLocator('iframe').first().getByText('R-18.3.1-function').waitFor();
  });

  test('Vue 2 运行时选择仅展示主库支持范围内的版本', async (t) => {
    const page = await workspace(t, '?framework=vue');
    await routeVue27(page);

    await page.route('https://registry.npmjs.org/vue', route => route.fulfill({
      json: {
        'dist-tags': { latest: '3.5.47' },
        versions: Object.fromEntries(['2.6.9', '2.6.10', '2.6.14', '2.7.0', '2.7.16', '3.5.47'].map(version => [version, {}])),
      },
    }));

    await page.locator('.version-select__runtime .t-select').first().click();
    const options = page.locator('.t-select-option:visible');
    await options.filter({ hasText: /^2\.6\.10$/ }).waitFor();
    assert.deepEqual(await options.allInnerTexts(), ['2.7.16', '2.6.14', '2.6.10']);
    await options.filter({ hasText: /^2\.7\.16$/ }).click();
    const panel = page.locator('[data-preview-id="1"]');
    await panel.locator('a[href="https://www.npmjs.com/package/tdesign-vue/v/1.17.1-naruto"]').waitFor();
    await page.frameLocator('iframe').first().getByText('打开 Demo', { exact: true }).click();
    await page.frameLocator('iframe').first().getByText('Hello, TDesign 1.17.1-naruto!', { exact: true }).waitFor();
    await panel.locator('.version-select__version .t-select').click();
    await page.locator('.t-select-option:visible').filter({ hasText: /^1\.17\.1-naruto$/ }).waitFor();
    assert.deepEqual(await page.locator('.t-select-option:visible').allInnerTexts(), ['1.17.1-naruto']);
    await page.getByPlaceholder('包名@版本、pkg.pr.new 链接或 npm i 包名').fill('tdesign-vue@1.17.1');
    await page.getByRole('button', { name: '导入', exact: true }).click();
    await page.getByText('主库版本与当前 Vue 运行时不兼容，请切换运行时后导入', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await panel.locator('.version-select__runtime .t-select').click();
    await page.locator('.t-select-option:visible').filter({ hasText: /^2\.6\.14$/ }).click();
    await panel.locator('a[href="https://www.npmjs.com/package/tdesign-vue/v/1.17.1"]').waitFor();
    await page.frameLocator('iframe').first().getByText('打开 Demo', { exact: true }).click();
    await page.frameLocator('iframe').first().getByText('Hello, TDesign 1.17.1!', { exact: true }).waitFor();
    await panel.locator('.version-select__version .t-select').click();
    await page.locator('.t-select-option:visible').filter({ hasText: /^1\.17\.1$/ }).waitFor();
    assert.deepEqual(await page.locator('.t-select-option:visible').allInnerTexts(), ['1.17.1']);
  });

  test('Vue 2.7 编译 script setup 并隔离不支持该语法的面板', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'vue',
      panels: [{ id: 1, version: '1.17.1' }, { id: 2, version: '1.17.1-naruto', runtimeVersion: '2.7.16' }],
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

  test('解析 latest 时版本与运行时字段保持对齐', async (t) => {
    const page = await workspace(t, '');
    await page.route('https://registry.npmjs.org/tdesign-react', route => route.fulfill({ status: 503 }));
    await page.goto(workspaceUrl(shareHash({
      framework: 'react',
      panels: [{ id: 1, version: 'latest' }],
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
      source: 'export default () => <div>Latest</div>',
    })));
    await page.locator('[data-preview-id="1"]').getByText(/无法解析 latest/).waitFor();
    const version = page.locator('[data-preview-id="1"] .version-select__version .t-select');
    const runtime = page.locator('[data-preview-id="1"] .version-select__runtime .t-select');
    const link = page.locator('[data-preview-id="1"] a[href="https://www.npmjs.com/package/react/v/18.3.1"]');
    const [versionBox, runtimeBox, linkBox] = await Promise.all([
      version.boundingBox(),
      runtime.boundingBox(),
      link.boundingBox(),
    ]);

    assert.ok(versionBox && runtimeBox && linkBox);
    assert.equal(versionBox.x, runtimeBox.x);
    assert.ok(runtimeBox.y > versionBox.y);
    assert.ok(linkBox.x >= runtimeBox.x + runtimeBox.width);
  });

  test('Vue 3 异步组件超时后提示未响应，禁止录制空白画面', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'vue-next',
      panels: [{ id: 1, version: '1.21.1' }],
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
    await assertBottomAlert(page, 'warning');
    assert.ok(await page.getByText('开始录制', { exact: true }).isDisabled());
    assert.equal(await page.locator('iframe').count(), 0);
  });
});
