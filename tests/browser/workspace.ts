import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { RUNTIMES } from '@playground/common/framework';

import { routeReact, routeVue27 } from './helpers/runtime';
import { example, readShare, resizePreviews, shareHash, workspace, workspaceUrl } from './helpers/workspace';

describe('workspace', () => {
  test('切换运行时仅更新当前面板，分享恢复所选版本', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'react',
      panels: [1, 2].map(id => ({
        id,
        version: '1.19.1',
      })),
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
      source: `import { version } from 'react';
import { MessagePlugin } from 'tdesign-react';
export default () => <button onClick={() => MessagePlugin.success('Ready')}>{version}</button>`,
    }));

    const catalog = Promise.withResolvers<void>();
    let requests = 0;

    await page.route('https://registry.npmjs.org/react', async (route) => {
      requests++;
      await catalog.promise;
      await route.fulfill({
        json: { versions: Object.fromEntries(['15.0.0', '16.13.1', '17.0.2', '18.3.1', RUNTIMES.react.version].map(version => [version, {}])) },
      });
    });
    await routeReact(page, [17, 18]);

    await page.getByText('运行示例', { exact: true }).click();
    const panel = page.locator('[data-preview-id="1"]');
    const preview = panel.frameLocator('iframe');
    const other = page.locator('[data-preview-id="2"]').frameLocator('iframe');
    await preview.getByRole('button', { name: RUNTIMES.react.version }).waitFor();

    const loading = page.getByText(/加载版本列表/);
    await page.locator('.version-select__runtime .t-select').last().click();
    await loading.waitFor();
    await page.keyboard.press('Escape');
    await loading.waitFor({ state: 'hidden' });

    for (const version of ['17.0.2', '18.3.1']) {
      await panel.locator('.version-select__runtime .t-select').click();
      if (version === '17.0.2') {
        await loading.waitFor();
        catalog.resolve();
      }

      const options = page.locator('.t-select-option:visible');
      const option = options.getByText(version, { exact: true });
      await option.waitFor();
      assert.equal(await loading.count(), 0);
      assert.equal(requests, 1);
      const values = await options.allInnerTexts();
      assert.ok(!values.includes('15.0.0') && !values.includes('16.13.1'));
      await option.click();
      await preview.getByRole('button', { name: version }).click();
      await preview.getByText('Ready', { exact: true }).waitFor();
      await other.getByRole('button', { name: RUNTIMES.react.version }).waitFor();
    }

    await page.getByText('分享').click();
    const url = await page.locator('.t-dialog textarea').inputValue();

    assert.deepEqual(readShare(url).panels, [{
      id: 1,
      runtimeVersion: '18.3.1',
      version: '1.19.1',
    }, {
      id: 2,
      version: '1.19.1',
    }]);

    await page.goto(workspaceUrl(new URL(url).hash));
    await page.getByText('运行示例', { exact: true }).click();
    await preview.getByRole('button', { name: '18.3.1' }).waitFor();
    await other.getByRole('button', { name: RUNTIMES.react.version }).waitFor();
  });

  test('运行时选项遵循主库兼容范围，切换后更新候选版本并拒绝不兼容导入', async (t) => {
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
    await page.getByRole('button', {
      name: '导入',
      exact: true,
    }).click();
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

  for (const framework of ['vue-next', 'vue', 'react']) {
    test(framework + ' 默认双面板可用', async (t) => {
      const page = await workspace(t, '?framework=' + framework);
      await page.getByText('暂无差异', { exact: true }).waitFor();
      assert.equal(page.frames().length, 3);
      for (const frame of page.frames().slice(1)) {
        await frame.getByText('打开 Demo').waitFor();
      }
    });
  }

  test('同步开关不改变主面板名称和选择，菜单可切换主面板且当前项不可用', async (t) => {
    const page = await example(t, true);
    const card = (id: number) => page.locator(`[data-preview-id="${id}"]`);
    await card(2).getByTitle('更多面板操作').click();
    await page.getByText('设为主面板', { exact: true }).click();
    await card(2).locator('.version-card__title').filter({ hasText: '主面板' }).waitFor();
    await card(1).locator('.version-card__title').filter({ hasText: '对比面板' }).waitFor();

    await card(2).getByTitle('更多面板操作').click();
    await page.getByText('设为主面板', { exact: true }).click();
    await card(2).locator('.version-card__title').filter({ hasText: '主面板' }).waitFor();
    await card(1).locator('.version-card__title').filter({ hasText: '对比面板' }).waitFor();

    await card(2).getByTitle('更多面板操作').click();
    await page.getByText('设为主面板', { exact: true }).waitFor({ state: 'hidden' });

    const sync = page.getByRole('switch', { name: '同步操作' });
    await sync.click();
    await card(2).locator('.version-card__title').filter({ hasText: '主面板' }).waitFor();
    await card(1).locator('.version-card__title').filter({ hasText: '对比面板' }).waitFor();

    await card(1).getByTitle('更多面板操作').click();
    await page.getByText('设为主面板', { exact: true }).click();
    await page.getByText('设为主面板', { exact: true }).waitFor({ state: 'hidden' });
    await card(1).locator('.version-card__title').filter({ hasText: '主面板' }).waitFor();
    await card(2).locator('.version-card__title').filter({ hasText: '对比面板' }).waitFor();

    await sync.click();
    await card(1).locator('.version-card__title').filter({ hasText: '主面板' }).waitFor();
    await card(2).locator('.version-card__title').filter({ hasText: '对比面板' }).waitFor();
  });

  test('隐藏主面板后提示切换，恢复面板不重置主面板，缺失徽章时显示普通链接', async (t) => {
    const page = await example(t, true);
    await page.getByTitle('更多面板操作').first().click();
    await page.getByText('隐藏面板', { exact: true }).click();
    await page.getByText('主面板已切换到 02').waitFor();
    await page.getByText('恢复面板 01').click();
    await page.locator('[data-preview-id="2"] .version-card__title').filter({ hasText: '主面板' }).waitFor();
    await page.route('**/badge.svg', route => route.fulfill({ status: 404 }));
    await page.getByText('分享', { exact: true }).click();
    await page.getByText('Markdown', { exact: true }).click();
    assert.match(await page.locator('.t-dialog textarea').inputValue(), /^\[Open in Playground\]\(http/);
  });

  test('隐藏中间面板后可拖动分隔条，添加和删除面板时保留隐藏状态', async (t) => {
    const page = await example(t);
    const card = (id: number) => page.locator(`[data-preview-id="${id}"]`);
    const separator = page.getByTitle('拖动调整预览宽度，双击恢复等宽');
    const second = card(2).frameLocator('iframe');
    await second.getByText('Plus').click();
    await second.getByText('1-80').waitFor();
    await page.getByText('添加面板', { exact: true }).click();
    await card(3).frameLocator('iframe').getByText('Plus').waitFor();

    await card(2).getByTitle('更多面板操作').click();
    await page.getByText('隐藏面板', { exact: true }).click();
    await page.getByText('隐藏面板', { exact: true }).waitFor({ state: 'detached' });
    const restore = page.getByText('恢复面板 02');
    await restore.waitFor();
    assert.equal(await separator.count(), 1);
    const x = await resizePreviews(page);
    await page.waitForFunction(start => globalThis.document.querySelector('.preview-grid__separator')!.getBoundingClientRect().x > start, x);

    await card(3).getByTitle('更多面板操作').click();
    await page.getByText('删除面板', { exact: true }).click();
    await card(3).waitFor({ state: 'detached' });
    await restore.waitFor();
    assert.equal(await separator.count(), 0);

    await restore.click();
    await second.getByText('1-80').waitFor();
    assert.equal(await separator.count(), 1);
  });

  for (const enabled of [true, false]) {
    test(`单面板收起对比控件，分享和添加面板保留${enabled ? '同步' : '独立'}设置`, async (t) => {
      const page = await example(t, enabled);

      await page.setViewportSize({
        width: 390,
        height: 844,
      });
      const sync = page.getByRole('switch', { name: '同步操作' });
      const markers = page.getByRole('switch', { name: '标记差异' });
      await markers.waitFor();
      await page.getByTitle('更多面板操作').last().click();
      await page.getByText('删除面板', { exact: true }).click();
      await markers.waitFor({ state: 'detached' });
      assert.equal(await sync.count(), 0);
      assert.equal(await markers.count(), 0);
      assert.ok(await page.getByRole('button', { name: '开始录制' }).isVisible());
      await page.locator('.version-card__title').filter({ hasText: '主面板' }).waitFor();

      await page.getByRole('button', {
        name: '分享',
        exact: true,
      }).click();
      const url = await page.locator('.t-dialog textarea').inputValue();
      assert.equal(readShare(url).syncEnabled, enabled);
      await page.goto(url);
      await page.getByText('运行示例', { exact: true }).waitFor();
      assert.equal(await sync.count(), 0);

      await page.getByRole('button', { name: '添加面板' }).click();
      await markers.waitFor();
      assert.ok(await sync.isEnabled());
      assert.ok(await markers.isVisible());

      await page.getByText('运行示例', { exact: true }).click();
      const first = page.locator('iframe').first().contentFrame();
      const second = page.locator('iframe').last().contentFrame();
      await second.getByText('0-80').waitFor();
      await first.getByText('Plus').press('Space');
      await first.getByText('1-80').waitFor();
      await second.getByText(enabled ? '1-80' : '0-80').waitFor();
    });
  }

  test('依赖导入拒绝其它框架的主库、图标和 Chat', async (t) => {
    for (const framework of ['vue-next', 'vue', 'react']) {
      const page = await workspace(t, '?framework=' + framework);
      await page.locator('.version-select__version .t-select').first().click();
      const input = page.getByPlaceholder('包名@版本、pkg.pr.new 链接或 npm i 包名');
      const other = framework === 'react' ? 'vue-next' : 'react';

      for (const source of [
        `tdesign-${other}@1.0.0`,
        `tdesign-icons-${other}@0.4.10`,
        `@tdesign-${other}/chat@0.1.0`,
        `https://pkg.pr.new/Tencent/tdesign-${other}/tdesign-${other}@123`,
      ]) {
        await input.fill(source);
        await page.getByRole('button', {
          name: '导入',
          exact: true,
        }).click();
        await page.getByText(/无法导入，请检查包名或链接/).first().waitFor();
        assert.equal(await input.inputValue(), source);
        assert.equal(await page.locator('.t-select-option:visible').filter({ hasText: source }).count(), 0);
      }

      await page.close();
    }
  });

  test('版本列表加载期间可导入并选用扩展，不影响另一面板', async (t) => {
    const page = await example(t);
    const catalog = Promise.withResolvers<void>();

    await page.route('https://registry.npmjs.org/tdesign-vue-next', async (route) => {
      await catalog.promise;
      await route.fulfill({ json: { versions: { '1.21.1': {} } } });
    });
    await page.locator('.version-select__version .t-select').first().click();
    await page.getByText(/加载版本列表/).waitFor();
    await page.getByPlaceholder('包名@版本、pkg.pr.new 链接或 npm i 包名').fill('@tdesign-vue-next/chat');
    await page.getByText('导入', { exact: true }).click();
    const selected = page.locator('[data-preview-dependencies]').getByText('Chat latest');
    const option = page.locator('.t-select-option').getByTitle('@tdesign-vue-next/chat@latest');
    await option.waitFor();
    assert.equal(await selected.count(), 0);
    await option.click();
    await page.locator('[data-preview-id="1"]').getByText('Chat latest').waitFor();
    catalog.resolve();
    assert.equal(await selected.count(), 1);
    assert.equal(await page.locator('[data-preview-id="2"]').getByText('Chat latest').count(), 0);
  });

  test('仅 npm i 命令可导入依赖', async (t) => {
    const page = await example(t);
    await page.route('https://registry.npmjs.org/tdesign-vue-next', route => route.fulfill({ json: { versions: { '1.21.1': {} } } }));
    await page.locator('.version-select__version .t-select').first().click();
    const input = page.getByPlaceholder('包名@版本、pkg.pr.new 链接或 npm i 包名');
    const submit = page.getByRole('button', {
      name: '导入',
      exact: true,
    });
    const option = page.locator('.t-select-option').getByTitle('@tdesign-vue-next/chat@0.7.0');

    for (const command of ['pnpm add @tdesign-vue-next/chat@0.7.0', 'yarn add @tdesign-vue-next/chat@0.7.0', 'npm install @tdesign-vue-next/chat@0.7.0']) {
      await input.fill(command);
      await submit.click();
      await page.getByText('无法导入，请检查包名或链接').first().waitFor();
      assert.equal(await option.count(), 0);
    }

    await input.fill('npm i @tdesign-vue-next/chat@0.7.0');
    await submit.click();
    await option.waitFor();
  });

  test('窄屏可切换同步与差异标记，并写入分享', async (t) => {
    const page = await workspace(t, '?framework=vue-next', {
      width: 390,
      height: 844,
    });

    await page.getByText('暂无差异', { exact: true }).waitFor();
    await page.getByRole('switch', { name: '同步操作' }).click();
    await page.getByRole('switch', { name: '标记差异' }).click();
    await page.getByRole('button', {
      name: '分享',
      exact: true,
    }).click();
    const snapshot = readShare(await page.locator('.t-dialog textarea').inputValue());
    assert.equal(snapshot.syncEnabled, false);
    assert.equal(snapshot.visualDiff, false);
  });

  test('点击编辑器快捷键提示运行当前源码', async (t) => {
    const page = await workspace(t, shareHash({
      framework: 'vue-next',
      panels: [{
        id: 1,
        version: '1.21.1',
      }],
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
      source: '<template><output>shortcut-run</output></template>',
    }));

    await page.getByText('运行示例', { exact: true }).waitFor();
    await page.locator('.editor-panel__shortcut').click();
    await page.locator('[data-preview-id="1"]').frameLocator('iframe').getByText('shortcut-run').waitFor();
  });

  test('点击标题保留当前地址和源码', async (t) => {
    const page = await workspace(t, '?framework=vue-next&from=test');
    await page.getByText('暂无差异').waitFor();
    await page.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText('edited-source');
    const url = page.url();
    await page.locator('.workspace-header__brand').click();
    assert.equal(page.url(), url);
    assert.match(await page.locator('.cm-content').innerText(), /edited-source/);
    assert.equal(await page.locator('.t-dialog:visible').count(), 0);
  });

  test('仅导入候选依赖时切换框架无需确认', async (t) => {
    const page = await workspace(t, '?framework=vue-next');
    await page.getByText('暂无差异').waitFor();
    await page.locator('.version-select__version .t-select').last().click();
    await page.locator('.version-select__package-input:visible').fill('@tdesign-vue-next/chat@0.7.0');
    await page.getByRole('button', {
      name: '导入',
      exact: true,
    }).click();
    await page.getByText('0.7.0', { exact: true }).first().waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.workspace-header__framework-field .t-select').click();
    await page.locator('.t-select-option:visible').filter({ hasText: 'react' }).click();
    await page.waitForURL('**/?framework=react');
    assert.equal(await page.locator('.t-dialog:visible').count(), 0);
  });

  test('每次进入带录制的分享页提示一次，不自动运行', async (t) => {
    const action = {
      type: 'click',
      button: 0,
      buttons: 0,
      detail: 1,
      x: 0.5,
      y: 0.5,
      target: 'background',
    };
    const snapshot = {
      framework: 'vue-next',
      source: '<template>shared</template>',
      panels: [{
        id: 1,
        version: '1.21.1',
      }],
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
      recording: {
        enabled: false,
        primaryId: 1,
        steps: [{
          delay: 10,
          action,
        }],
      },
    };
    const page = await workspace(t, shareHash(snapshot));
    const tip = page.getByText('此示例包含操作录制');
    await tip.waitFor();
    assert.equal(await page.locator('iframe').count(), 0);
    await page.getByText('跳过').click();
    await tip.waitFor({ state: 'hidden' });
    await page.reload();
    await tip.waitFor();
    await page.getByText('跳过').click();
    await tip.waitFor({ state: 'hidden' });
    await page.goto(workspaceUrl('') + shareHash({
      ...snapshot,
      source: '<template>another</template>',
    }));
    await tip.waitFor();
    assert.equal(await page.locator('iframe').count(), 0);
    await page.getByText('运行并复现', { exact: true }).click();
    await page.getByText('一键复现', { exact: true }).waitFor();
    await tip.waitFor({ state: 'hidden' });
  });
});
