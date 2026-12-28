import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';

import { RUNTIMES } from '@playground/common/framework';
import { reactRuntimeFiles } from '@playground/common/runtime';

import { readShare, runVue, shareHash, workspace, workspaceUrl } from './helpers/workspace';

import type { Page } from 'playwright-core';

const runtimeRequire = createRequire(new URL('../../packages/playground/package.json', import.meta.url));

async function routeReact(page: Page, majors: number[]) {
  const entries = await Promise.all(majors.map(async (major) => {
    const resolve = createRequire(new URL(`./fixtures/react/${major}/package.json`, import.meta.url));
    const reactManifest = resolve.resolve('react/package.json');
    const domManifest = resolve.resolve('react-dom/package.json');
    const react = resolve(reactManifest);
    const dom = resolve(domManifest);
    const objectAssign = react.dependencies?.['object-assign'];
    const manifests: Record<string, string> = {
      react: reactManifest,
      'react-dom': domManifest,
      scheduler: createRequire(domManifest).resolve('scheduler/package.json'),
    };

    if (objectAssign) {
      manifests['object-assign'] = createRequire(reactManifest).resolve('object-assign/package.json');
    }

    const files = reactRuntimeFiles(react.version, { objectAssign, scheduler: dom.dependencies.scheduler });
    const scripts = await Promise.all(files.map(async ({ file, packageName, version }) => {
      const manifest = manifests[packageName];
      const body = await readFile(join(dirname(manifest), file), 'utf8');
      return [`${packageName}@${version}/${file}`, { body, version: resolve(manifest).version }] as const;
    }));

    return [
      [`react@${react.version}/package.json`, { body: JSON.stringify(react), version: react.version }],
      [`react-dom@${dom.version}/package.json`, { body: JSON.stringify(dom), version: dom.version }],
      ...scripts,
    ] as const;
  }));
  const files = new Map<string, { body: string; version: string }>(entries.flat());

  await page.route('https://cdn.jsdelivr.net/npm/**', (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname).slice('/npm/'.length);
    const file = files.get(path);
    if (!file) return route.abort();
    return route.fulfill({
      body: file.body,
      contentType: path.endsWith('.json') ? 'application/json' : 'application/javascript',
      headers: {
        'access-control-allow-origin': '*',
        'access-control-expose-headers': 'x-jsd-version',
        'x-jsd-version': file.version,
      },
    });
  });
}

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

describe('runtime', () => {
  test('React 19 插件关闭后释放内容，保留示例的事件批处理', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'react',
      panels: [{ id: 1, version: '1.19.1' }, { id: 2, runtimeVersion: '19.0.0', version: '1.19.1' }],
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
      source: `import { useLayoutEffect, useRef, useState, version } from 'react';
import * as ReactDOM from 'react-dom';
import { DialogPlugin, LoadingPlugin, MessagePlugin } from 'tdesign-react';

function PluginContent({ children }) {
  useLayoutEffect(() => () => {
    const output = document.querySelector('#cleanups');
    output.textContent = String(Number(output.textContent) + 1);
  }, []);
  return <span>{children}</span>;
}

export default function Demo() {
  const [count, setCount] = useState(0);
  const loading = useRef(null);
  useLayoutEffect(() => {
    const output = document.querySelector('#commits');
    output.textContent += count + ' ';
  }, [count]);
  return <>
    <output>{version} {typeof ReactDOM.render}</output>
    <output id="commits" />
    <output id="cleanups">0</output>
    <button onClick={() => {
      const dialog = DialogPlugin.alert({ body: 'Plugin dialog', confirmBtn: 'Close dialog', onConfirm: () => dialog.destroy() });
    }}>Open dialog</button>
    <button onClick={() => MessagePlugin.success({ content: <PluginContent>Plugin message</PluginContent>, duration: 0 })}>Show message</button>
    <button onClick={() => {
      setCount(count + 1);
      MessagePlugin.closeAll();
      setCount(count + 2);
    }}>Close messages</button>
    <button onClick={() => {
      loading.current = LoadingPlugin({ attach: '#loading-target', text: <PluginContent>Plugin loading</PluginContent> });
    }}>Show loading</button>
    <button onClick={() => {
      setCount(count + 1);
      loading.current.hide();
      setCount(count + 2);
    }}>Hide loading</button>
    <div id="loading-target" style={{ position: 'relative', height: 80 }} />
  </>;
}`,
    }));

    await routeReact(page, [19]);
    await page.getByText('运行示例', { exact: true }).click();

    for (const [id, version] of [[1, RUNTIMES.react.version], [2, '19.0.0']]) {
      const preview = page.locator(`[data-preview-id="${id}"]`).frameLocator('iframe');
      await preview.getByText(version + ' undefined', { exact: true }).waitFor();
      await preview.getByRole('button', { name: 'Open dialog' }).click();
      await preview.getByText('Plugin dialog', { exact: true }).waitFor();
      await preview.getByRole('button', { name: 'Close dialog' }).click();
      await preview.getByText('Plugin dialog', { exact: true }).waitFor({ state: 'hidden' });

      for (const count of [1, 2]) {
        await preview.getByRole('button', { name: 'Show message' }).click();
        await preview.getByText('Plugin message', { exact: true }).waitFor();
        await preview.getByRole('button', { name: 'Close messages' }).click();
        await preview.locator('#cleanups').filter({ hasText: new RegExp('^' + count + '$') }).waitFor();
        await preview.getByText('Plugin message', { exact: true }).waitFor({ state: 'hidden' });
      }

      await preview.getByRole('button', { name: 'Show loading' }).click();
      await preview.getByText('Plugin loading', { exact: true }).waitFor();
      await preview.getByRole('button', { name: 'Hide loading' }).click();
      await preview.locator('#cleanups').filter({ hasText: /^3$/ }).waitFor();
      const commits = preview.locator('#commits');
      await commits.filter({ hasText: /6\s*$/ }).waitFor();
      assert.equal((await commits.innerText()).trim(), '0 2 4 6');
    }
  });

  test('沙盒隔离主页面与存储，阻止网络和追加脚本，忽略全局状态消息', async (t) => {
    const hash = shareHash({
      framework: 'react',
      panels: [{ id: 1, version: '1.19.1' }],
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
      panels: [{ id: 1, version: '1.19.1' }],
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
      panels: [{ id: 1, version: '1.19.1' }],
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

  test('切换 React 主版本后使用所选运行时，分享保留面板配置', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'react',
      panels: [1, 2].map(id => ({ id, version: '1.19.1' })),
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
      source: `import { version } from 'react';
import { MessagePlugin } from 'tdesign-react';
export default () => <button onClick={() => MessagePlugin.success('Ready')}>{version}</button>`,
    }));

    await page.route('https://registry.npmjs.org/react', route => route.fulfill({
      json: { versions: Object.fromEntries(['15.0.0', '16.13.1', '17.0.2', '18.3.1', RUNTIMES.react.version].map(version => [version, {}])) },
    }));
    await routeReact(page, [17, 18]);

    await page.getByText('运行示例', { exact: true }).click();
    const panel = page.locator('[data-preview-id="1"]');
    const preview = panel.frameLocator('iframe');
    const other = page.locator('[data-preview-id="2"]').frameLocator('iframe');
    await preview.getByRole('button', { name: RUNTIMES.react.version }).waitFor();

    for (const version of ['17.0.2', '18.3.1']) {
      await panel.locator('.version-select__runtime .t-select').click();
      const options = page.locator('.t-select-option:visible');
      const option = options.getByText(version, { exact: true });
      await option.waitFor();
      const values = await options.allInnerTexts();
      assert.ok(!values.includes('15.0.0') && !values.includes('16.13.1'));
      await option.click();
      await preview.getByRole('button', { name: version }).click();
      await preview.getByText('Ready', { exact: true }).waitFor();
      await other.getByRole('button', { name: RUNTIMES.react.version }).waitFor();
    }

    await page.getByText('分享').click();
    const url = await page.locator('.t-dialog textarea').inputValue();
    assert.deepEqual(readShare(url).panels, [{ id: 1, runtimeVersion: '18.3.1', version: '1.19.1' }, { id: 2, version: '1.19.1' }]);

    await page.goto(workspaceUrl(new URL(url).hash));
    await page.getByText('运行示例', { exact: true }).click();
    await preview.getByRole('button', { name: '18.3.1' }).waitFor();
    await other.getByRole('button', { name: RUNTIMES.react.version }).waitFor();
  });

  test('Vue 2 运行时选择仅展示主库支持范围内的版本', async (t) => {
    const page = await workspace(t, '?framework=vue');
    await routeVue27(page);

    await page.route('https://registry.npmjs.org/vue', route => route.fulfill({
      json: {
        'dist-tags': { latest: '3.5.48' },
        versions: Object.fromEntries(['2.6.9', '2.6.10', '2.6.14', '2.7.0', '2.7.16', '3.5.48'].map(version => [version, {}])),
      },
    }));

    const panel = page.locator('[data-preview-id="1"]');
    const preview = panel.frameLocator('iframe');
    await panel.locator('a[href="https://www.npmjs.com/package/tdesign-vue/v/1.17.1"]').waitFor();
    await preview.getByText('打开 Demo', { exact: true }).click();
    await preview.getByText('Hello, TDesign 1.17.1!', { exact: true }).waitFor();

    await panel.locator('.version-select__runtime .t-select').click();
    const options = page.locator('.t-select-option:visible');
    await options.filter({ hasText: /^2\.6\.14$/ }).waitFor();
    await options.filter({ hasText: /^2\.7\.16$/ }).waitFor();
    await options.filter({ hasText: /^2\.6\.10$/ }).waitFor();
    assert.deepEqual(await options.allInnerTexts(), ['2.7.16', '2.6.14', '2.6.10']);
    await options.filter({ hasText: /^2\.7\.16$/ }).click();
    await panel.locator('a[href="https://www.npmjs.com/package/tdesign-vue/v/1.17.1-naruto"]').waitFor();
    await preview.getByText('打开 Demo', { exact: true }).click();
    await preview.getByText('Hello, TDesign 1.17.1-naruto!', { exact: true }).waitFor();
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
    await preview.getByText('打开 Demo', { exact: true }).click();
    await preview.getByText('Hello, TDesign 1.17.1!', { exact: true }).waitFor();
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
    assert.ok(await page.getByText('开始录制', { exact: true }).isDisabled());
    assert.equal(await page.locator('iframe').count(), 0);
  });
});
