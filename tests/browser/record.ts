import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { confirmRecording, example, readShare, runVue, shareHash, workspace, workspaceUrl } from './helpers/workspace';

describe('record', () => {
  for (const sync of [true, false]) {
    test(sync ? '同步录制选择操作，分享回放保留模式与徽章设置' : '独立录制选择操作后只回放目标面板', async (t) => {
      const page = await example(t, sync, ['@tdesign-vue-next/chat@latest']);
      await page.getByText('开始录制', { exact: true }).click();
      await confirmRecording(page);
      for (const id of [1, 2]) {
        await page.locator(`[data-preview-id="${id}"]`).getByText('录制中').waitFor();
      }

      const panel = page.locator('iframe').nth(sync ? 0 : 1).contentFrame();
      await panel.getByText('Plus').click();
      await panel.locator('select').press('2');
      const check = async () => {
        await page.locator('iframe').last().contentFrame().getByText('1-280').waitFor();
        await page.locator('iframe').first().contentFrame().getByText(sync ? '1-280' : '0-80').waitFor();
      };

      await check();
      await page.getByText('结束录制', { exact: true }).click();
      await page.getByText('一键复现', { exact: true }).waitFor();
      assert.equal(await page.getByText(/^(同步复现 · 当前全部面板|独立复现 · 面板 \d+|\d+ 步操作)$/).count(), 0);
      if (!sync) {
        await page.getByText('一键复现', { exact: true }).click();
        await check();
        await page.getByText('一键复现', { exact: true }).waitFor();
        return;
      }

      await page.getByText('分享', { exact: true }).click();
      await page.getByText('Markdown 徽章', { exact: true }).click();
      const link = page.locator('.share-dialog__badge a');
      const url = (await link.getAttribute('href'))!;
      const saved = readShare(url);
      assert.deepEqual(saved.panels.map(panel => panel.extensions), [[], []]);
      const includeRecording = page.getByText('附带录制');
      await includeRecording.click();
      await page.waitForFunction(old => globalThis.document.querySelector<HTMLAnchorElement>('.share-dialog__badge a')?.href !== old, url);
      assert.match(await page.locator('.t-dialog textarea').inputValue(), /^\[!\[Open in TDesign Playground\]/);
      await includeRecording.click();
      await page.waitForFunction(original => globalThis.document.querySelector<HTMLAnchorElement>('.share-dialog__badge a')?.href === original, url);
      await page.keyboard.press('Escape');
      await page.locator('.t-dialog').waitFor({ state: 'hidden' });
      await page.goto(url);
      await page.getByText('运行并复现', { exact: true }).click();
      await check();
      await page.getByText('一键复现', { exact: true }).waitFor();
    });
  }

  test('补选文件须一次匹配全部步骤，复现按扩展名和同类文件的选择顺序分配', async (t) => {
    const target = {
      anchor: {
        by: 'id',
        count: 1,
        index: 0,
        tag: 'input',
        value: 'files',
      },
      path: [],
      scope: 'demo',
    };
    const page = await workspace(t, shareHash({
      framework: 'vue-next',
      panels: [{
        id: 1,
        version: '1.21.1',
      }],
      primaryId: 1,
      recording: {
        enabled: false,
        primaryId: 1,
        steps: [['.txt'], ['', '.csv', '.txt']].map(extensions => ({
          action: {
            extensions,
            target,
            type: 'files',
          },
          delay: 0,
        })),
      },
      source: `<template>
        <input id="files" type="file" multiple @change="pick">
        <output>{{ groups.join(';') }}</output>
      </template>
      <script setup>
        import { ref } from 'vue'
        const groups = ref([])
        function pick(event) {
          groups.value.push(Array.from(event.target.files, file => file.name).join(','))
        }
      </script>`,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
    }));

    await page.getByText('跳过', { exact: true }).click();
    const choose = page.getByRole('button', { name: '选择文件并复现' });

    async function select(names: string[]) {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), choose.click()]);
      assert.ok(chooser.isMultiple());
      await chooser.setFiles(names.map(name => ({
        buffer: Buffer.alloc(0),
        mimeType: 'text/plain',
        name,
      })));
    }

    await select(['only.txt']);
    await select(['a.txt', 'b.txt', 'c.txt', 'd.txt']);
    assert.equal(await page.locator('iframe').count(), 0);
    await select(['data.CSV', 'first.txt', 'extra.md', 'second.txt']);
    await page.frameLocator('iframe').locator('output').getByText('first.txt;extra.md,data.CSV,second.txt').waitFor();
  });

  test('次面板查询失败时仍能独立回放主面板并显示不可用状态', async (t) => {
    const page = await workspace(t, '?pr=123');
    const request = Promise.withResolvers<void>();

    await page.route('https://registry.npmjs.org/tdesign-react', async (route) => {
      await request.promise;
      await route.fulfill({ status: 503 });
    });
    const anchor = {
      by: 'text',
      value: 'Run',
      tag: 'button',
      count: 1,
      index: 0,
    };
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
        anchor,
      },
    };
    const hash = shareHash({
      framework: 'react',
      source: 'export default function Demo(){return <button onClick={e=>e.currentTarget.textContent="Done"}>Run</button>}',
      panels: [{
        id: 1,
        version: '1.19.1',
      }, {
        id: 2,
        version: 'latest',
      }],
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: true,
      recording: {
        enabled: false,
        primaryId: 1,
        steps: [{
          delay: 0,
          action,
        }],
      },
    });

    await page.goto(workspaceUrl(hash));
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
    assert.ok(await page.getByRole('button', {
      name: '分享',
      exact: true,
    }).isDisabled());
    await page.getByText('重新录制', { exact: true }).click();
    await page.getByText(/重置面板 01/).waitFor();
    await confirmRecording(page);
    await page.locator('[data-preview-id="1"]').getByText('录制中').waitFor();
    assert.equal(await page.locator('[data-preview-id="2"]').getByText('录制中').count(), 0);
    await page.locator('iframe').first().contentFrame().getByText('Run').click();
    await done.waitFor();
    await page.getByText('结束录制', { exact: true }).click();
    await page.getByText(/已保存 \d+ 步操作/).waitFor();
    await page.getByText(/无法解析 latest/).waitFor();
  });

  test('独立录制使用修改后的源码和所选版本复现，分享后行为一致', async (t) => {
    const originalVersion = '1.0.0';
    const nextVersion = '1.0.1';
    const source = `<template><button @click="n++">Plus</button><output>{{n}}-{{fixtureVersion}}</output></template>
    <script setup>import {ref} from 'vue';import {fixtureVersion} from 'tdesign-vue-next';const n=ref(0)</script>`;
    const page = await runVue(t, source, {
      panels: [1, 2].map(id => ({
        id,
        version: originalVersion,
      })),
      visualDiff: false,
    }, async (page) => {
      await page.evaluate(() => {
        const Channel = globalThis.MessageChannel;
        globalThis.recordedClicks = 0;
        // 跨面板操作需等待父页面接收，示例自身的渲染完成不代表录制消息已送达
        globalThis.MessageChannel = class extends Channel {
          constructor() {
            super();
            this.port1.addEventListener('message', ({ data }) => {
              if (data?.type === 'action' && data.action.type === 'click') {
                globalThis.recordedClicks++;
              }
            });
          }
        };
      });
      await page.route('https://registry.npmjs.org/tdesign-vue-next', route => route.fulfill({
        json: { versions: {
          [originalVersion]: {},
          [nextVersion]: {},
        } },
      }));
      await page.route(/^https:\/\/cdn\.jsdelivr\.net\/npm\/tdesign-vue-next@1\.0\.[01]\//, (route) => {
        const url = new URL(route.request().url());
        const version = /tdesign-vue-next@([^/]+)/.exec(url.pathname)![1];
        const css = url.pathname.endsWith('.css');

        return route.fulfill({
          contentType: css ? 'text/css' : 'application/javascript',
          headers: { 'x-jsd-version': version },
          body: css ? ':root{}' : 'module.exports = { Button: {}, fixtureVersion: ' + JSON.stringify(version) + ' };',
        });
      });
    });
    const text = (label: string) => page.getByText(label, { exact: true });
    const left = page.locator('iframe').first().contentFrame();
    const right = page.locator('iframe').last().contentFrame();
    await left.getByText('0-' + originalVersion).waitFor();
    await right.getByText('0-' + originalVersion).waitFor();
    const select = page.locator('.version-select__version .t-select').last();
    await text('开始录制').click();
    await confirmRecording(page);
    const leftButton = left.getByRole('button', { name: 'Plus' });
    const rightButton = right.getByRole('button', { name: 'Plus' });
    // 使用原生键盘激活，避免预览重置后浏览器尚未更新鼠标命中区域
    await rightButton.press('Space');
    await right.getByText('1-' + originalVersion).waitFor();
    await page.waitForFunction(() => globalThis.recordedClicks === 1);
    await leftButton.press('Space');
    await left.getByText('1-' + originalVersion).waitFor();
    await page.waitForFunction(() => globalThis.recordedClicks === 2);
    await rightButton.press('Space');
    await right.getByText('2-' + originalVersion).waitFor();
    await page.waitForFunction(() => globalThis.recordedClicks === 3);
    // 录制期间主库与运行时版本选择统一禁用
    assert.ok(await select.isDisabled());
    assert.ok(await page.locator('.version-select__runtime .t-select').last().isDisabled());
    await page.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(source.replace('n++', 'n+=3'));
    await right.getByText('2-' + originalVersion).waitFor();
    await text('结束录制').click();
    await select.click();
    await page.locator('.version-select__package-input:visible').fill('tdesign-vue-next@' + nextVersion);
    await page.getByRole('button', {
      name: '导入',
      exact: true,
    }).click();
    await page.keyboard.press('Escape');
    await select.click();
    await page.locator('.t-select-option:visible').filter({ hasText: nextVersion }).first().click();
    await right.getByText('0-' + nextVersion).waitFor();
    const check = async () => {
      await text('一键复现').click();
      await left.getByText('3-' + originalVersion).waitFor();
      await right.getByText('6-' + nextVersion).waitFor();
      await text('一键复现').waitFor();
    };

    await check();
    await text('分享').click();
    const url = await page.locator('.t-dialog textarea').inputValue();
    const saved = readShare(url);
    assert.deepEqual(saved.panels.map(panel => panel.version), [originalVersion, nextVersion]);
    assert.deepEqual(saved.recording!.steps.filter(step => step.action.type === 'click').map(step => step.panelId), [2, 1, 2]);
    await page.goto('about:blank');
    await page.goto(url);
    await text('跳过').click();
    await text('分享').click();
    await text('附带录制').waitFor();
    assert.equal(await page.locator('iframe').count(), 0);
    await page.keyboard.press('Escape');
    await page.locator('.t-dialog').waitFor({ state: 'hidden' });
    await check();
  });

  test('未运行草稿只分享当前配置，取消删除时保留本地录制', async (t) => {
    const chat = '@tdesign-vue-next/chat@latest';
    const page = await example(t, false, [chat]);
    const text = (label: string) => page.getByText(label, { exact: true });
    await text('开始录制').click();
    await confirmRecording(page);
    await page.locator('iframe').first().contentFrame().getByText('Plus').click();
    await page.locator('iframe').first().contentFrame().getByText('1-80').waitFor();
    await text('结束录制').click();
    await text('一键复现').waitFor();

    const draft = '<script setup>import { Chat } from "@tdesign-vue-next/chat"</script><template><Chat /></template>';
    await page.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText(draft);
    await text('分享').click();
    const include = page.getByRole('checkbox', { name: '附带录制' });
    assert.ok(await include.isDisabled());
    assert.equal(await include.isChecked(), false);
    const reason = page.getByText('请先运行当前源码', { exact: true });
    assert.ok(await reason.isHidden());
    await page.getByRole('button', { name: '无法附带录制的原因' }).hover();
    await reason.waitFor();
    const url = await page.locator('.t-dialog textarea').inputValue();
    const saved = readShare(url);
    assert.equal(saved.source.trimEnd(), draft);
    assert.equal(saved.recording, undefined);
    assert.deepEqual(saved.panels[0].extensions, [chat]);
    await page.keyboard.press('Escape');
    await text('一键复现').waitFor();
    await text('删除录制').waitFor();
    await text('删除录制').click();
    const dialog = page.locator('.t-dialog').filter({ hasText: '删除录制？' });
    await dialog.getByRole('button', { name: '取消' }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await text('一键复现').isVisible());

    await text('删除录制').click();
    await dialog.getByRole('button', {
      name: '确认',
      exact: true,
    }).click();
    await text('一键复现').waitFor({ state: 'detached' });
    assert.equal(await text('删除录制').count(), 0);
  });

  test('删除独立录制依赖的面板需确认，取消保留面板和录制，确认后一并删除', async (t) => {
    const page = await example(t);
    const panel = page.locator('[data-preview-id="2"]');
    const replay = page.getByText('一键复现', { exact: true });
    await page.getByText('开始录制', { exact: true }).click();
    await confirmRecording(page);
    await panel.frameLocator('iframe').getByText('Plus').click();
    await panel.frameLocator('iframe').getByText('1-80').waitFor();
    await page.getByText('结束录制', { exact: true }).click();
    await replay.waitFor();

    async function requestRemoval() {
      await panel.getByTitle('更多面板操作').click();
      await page.getByText('删除面板', { exact: true }).click();
    }

    const dialog = page.locator('.t-dialog').filter({ hasText: '删除面板？' });
    await requestRemoval();
    await dialog.getByText(/删除整段录制/).waitFor();
    await dialog.getByRole('button', { name: '取消' }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.ok(await panel.isVisible());
    assert.ok(await replay.isEnabled());

    await requestRemoval();
    await dialog.getByRole('button', {
      name: '确认',
      exact: true,
    }).click();
    await panel.waitFor({ state: 'detached' });
    assert.equal(await replay.count(), 0);
    await page.getByText('分享', { exact: true }).click();
    const shared = readShare(await page.locator('.t-dialog textarea').inputValue());
    assert.deepEqual(shared.panels.map(item => item.id), [1]);
    assert.equal(shared.recording, undefined);
    assert.equal(await page.getByRole('checkbox', { name: '附带录制' }).count(), 0);
  });

  test('拖动录制与回放保留按下和释放事件', async (t) => {
    const page = await runVue(t, `<template>
    <div style="padding:20px;user-select:none" @mousedown="state='pressed'" @mouseup="state+='-released'">Drag</div>
    <output>{{state}}</output>
    </template><script setup>import {ref} from 'vue';const state=ref('idle')</script>`, {
      panels: [{
        id: 1,
        version: '1.21.1',
      }],
      visualDiff: false,
    });

    await page.frameLocator('iframe').getByText('idle').waitFor();
    await page.getByText('开始录制', { exact: true }).click();
    await confirmRecording(page);
    await page.getByText(/剩余 \d+ 秒/).waitFor();
    const first = page.locator('iframe').first().contentFrame();
    const { x, y } = (await first.getByText('Drag').boundingBox())!;
    await page.mouse.move(x + 5, y + 16);
    await page.mouse.down();
    await first.getByText('pressed', { exact: true }).waitFor();
    await page.mouse.move(x + 390, y + 16, { steps: 12 });
    await page.mouse.up();
    await first.getByText('pressed-released', { exact: true }).waitFor();
    await page.getByText('结束录制', { exact: true }).click();
    await page.getByText('一键复现', { exact: true }).click();
    await page.getByText('停止复现', { exact: true }).waitFor();
    await page.getByText('一键复现', { exact: true }).waitFor();
    await first.getByText('pressed-released', { exact: true }).waitFor();
  });
});
