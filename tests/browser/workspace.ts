import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { example, readShare, resizePreviews, shareHash, workspace, workspaceUrl } from './helpers/workspace';

import type { Locator } from 'playwright-core';

describe('workspace', () => {
  for (const framework of ['vue-next', 'vue', 'react']) {
    test(framework + ' 默认双面板可用', async (t) => {
      const page = await workspace(t, '?framework=' + framework);
      await page.getByText('暂无差异', { exact: true }).waitFor();
      assert.equal(page.frames().length, 3);
      for (const frame of page.frames().slice(1)) {
        await frame.getByText('打开 Demo').waitFor();
      }

      assert.equal(page.workers().length, 0);
    });
  }

  test('源码与工具栏顶部对齐，工具栏随预览区域调整宽度', async (t) => {
    const page = await workspace(t, '?framework=vue-next');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByText('暂无差异', { exact: true }).waitFor();
    const source = page.locator('.workspace__source-panel');
    const toolbar = page.locator('.comparison-toolbar');
    const preview = page.locator('.preview-grid');
    const divider = page.getByTitle('拖动调整源码宽度，双击恢复默认宽度');

    async function assertLayout() {
      const [editorBox, toolbarBox, previewBox] = await Promise.all([source.boundingBox(), toolbar.boundingBox(), preview.boundingBox()]);
      assert.ok(editorBox && toolbarBox && previewBox);
      assert.ok(Math.abs(editorBox.y - toolbarBox.y) <= 1);
      assert.ok(Math.abs(toolbarBox.x - previewBox.x) <= 1);
      assert.ok(Math.abs(toolbarBox.width - previewBox.width) <= 1);
      assert.ok(previewBox.y >= toolbarBox.y + toolbarBox.height);
      assert.ok(Math.abs(editorBox.y + editorBox.height - previewBox.y - previewBox.height) <= 1);
    }

    await assertLayout();
    await divider.focus();
    await divider.press('ArrowRight');
    await assertLayout();
    await page.getByRole('button', { name: '隐藏源码' }).click();
    const [toolbarBox, previewBox] = await Promise.all([toolbar.boundingBox(), preview.boundingBox()]);
    assert.ok(toolbarBox && previewBox);
    assert.ok(Math.abs(toolbarBox.x - previewBox.x) <= 1);
    assert.ok(Math.abs(toolbarBox.width - previewBox.width) <= 1);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: '显示源码' }).click();
    const [mobileToolbar, mobileSource, mobilePreview] = await Promise.all([toolbar.boundingBox(), source.boundingBox(), preview.boundingBox()]);
    assert.ok(mobileToolbar && mobileSource && mobilePreview);
    assert.ok(mobileToolbar.y + mobileToolbar.height <= mobileSource.y);
    assert.ok(mobileSource.y + mobileSource.height <= mobilePreview.y);
    await page.locator('.editor-panel__bar--header .tooltip-icon').last().click();
    assert.ok(await toolbar.isVisible());
    await page.keyboard.press('Escape');
    assert.ok(await preview.isVisible());
  });

  test('同步开关不改变主面板名称和选择，菜单可切换主面板且当前项不可用', async (t) => {
    const page = await example(t, true);
    const card = (id: number) => page.locator(`[data-preview-id="${id}"]`);
    await card(2).getByTitle('更多面板操作').click();
    await page.getByText('设为主面板', { exact: true }).click();
    await card(2).locator('.version-card__title').filter({ hasText: '主面板' }).waitFor();
    await card(1).locator('.version-card__title').filter({ hasText: '对比面板' }).waitFor();
    await page.locator('.comparison-toolbar__markers .comparison-toolbar__help').hover();
    await page.getByText('以主面板为基准进行对比', { exact: true }).waitFor();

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
    await page.locator('.comparison-toolbar__markers .comparison-toolbar__help').hover();
    await page.getByText('以主面板为基准进行对比', { exact: true }).waitFor();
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
    await page.waitForFunction(() => [...globalThis.document.querySelectorAll('[data-preview-id]')].every(panel => panel.getBoundingClientRect().width > 240));
  });

  for (const enabled of [true, false]) {
    test(`单面板收起对比控件，分享和添加面板保留${enabled ? '同步' : '独立'}设置`, async (t) => {
      const page = await example(t, enabled);
      await page.setViewportSize({ width: 390, height: 844 });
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

      await page.getByRole('button', { name: '分享', exact: true }).click();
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
      const first = page.frameLocator('iframe').first();
      const second = page.frameLocator('iframe').last();
      await second.getByText('0-80').waitFor();
      await first.getByText('Plus').press('Space');
      await first.getByText('1-80').waitFor();
      await second.getByText(enabled ? '1-80' : '0-80').waitFor();
    });
  }

  test('窄屏运行定位到预览，可切换面板，编译失败时定位到错误并标明上次结果', async (t) => {
    const page = await workspace(t, '?framework=vue-next', { width: 390, height: 844 });
    const run = page.getByText('重新运行', { exact: true });
    const inViewport = (node: Element) => {
      const { top, left, right } = node.getBoundingClientRect();
      return top >= 0 && top < globalThis.innerHeight && left >= 0 && right <= globalThis.innerWidth;
    };

    await page.getByText('暂无差异', { exact: true }).waitFor();
    const editor = page.locator('.editor-panel');
    const editorHeight = ((await editor.boundingBox()))!.height;
    await page.evaluate(() => globalThis.scrollTo(0, 240));
    await page.evaluate(() => globalThis.scrollTo(0, 0));
    assert.equal(((await editor.boundingBox()))!.height, editorHeight);
    await run.click();
    const frames = page.locator('iframe');
    await page.frameLocator('iframe').first().getByText('打开 Demo').waitFor();
    assert.ok(await frames.first().evaluate(inViewport));
    assert.equal(page.workers().length, 0);
    await page.getByText('面板 02', { exact: true }).click();
    assert.ok(await frames.last().evaluate(inViewport));
    const background = (node: Element) => globalThis.getComputedStyle(node).backgroundColor;
    const surface = page.locator('[data-preview-id="2"] .version-preview');
    const documentRoot = page.frameLocator('[data-preview-id="2"] iframe').locator('html');
    assert.equal(await surface.evaluate(background), await documentRoot.evaluate(background));

    await page.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText('<template><div></template>');
    await page.locator('.editor-panel__wrap').click();
    await run.click();
    await page.getByText('上次运行结果', { exact: true }).waitFor();
    assert.ok(await page.locator('.t-alert pre').evaluate(inViewport));
    await page.frameLocator('iframe').last().getByText('打开 Demo').waitFor();
    await page.locator('.editor-panel__bar--header .t-icon-file-restore').click();
    await run.click();
    await page.getByText('上次运行结果', { exact: true }).waitFor({ state: 'hidden' });
    await page.getByText('暂无差异', { exact: true }).waitFor();
  });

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
        await page.getByRole('button', { name: '导入', exact: true }).click();
        await page.getByText(/无法导入，请检查包名或链接/).first().waitFor();
        assert.equal(await input.inputValue(), source);
        assert.equal(await page.locator('.t-select-option:visible').filter({ hasText: source }).count(), 0);
      }

      await page.close();
    }
  });

  test('导入扩展后从版本列表选用，不影响另一面板', async (t) => {
    const page = await example(t);
    await page.route('https://registry.npmjs.org/tdesign-vue-next', route => route.fulfill({ json: { versions: { '1.21.1': {} } } }));
    await page.locator('.version-select__version .t-select').first().click();
    await page.getByPlaceholder('包名@版本、pkg.pr.new 链接或 npm i 包名').fill('@tdesign-vue-next/chat');
    await page.getByText('导入', { exact: true }).click();
    const selected = page.locator('[data-preview-dependencies]').getByText('Chat latest');
    const option = page.locator('.t-select-option').getByTitle('@tdesign-vue-next/chat@latest');
    await option.waitFor();
    assert.equal(await page.getByText(/已导入|在本面板选用/).count(), 0);
    assert.equal(await selected.count(), 0);
    await option.click();
    await page.locator('[data-preview-id="1"]').getByText('Chat latest').waitFor();
    assert.equal(await selected.count(), 1);
    const dependencyHeight = await page.locator('[data-preview-id="1"] [data-preview-dependencies]').evaluate(element => element.getBoundingClientRect().height);
    assert.ok(dependencyHeight < 64);
  });

  test('仅 npm i 命令可导入依赖', async (t) => {
    const page = await example(t);
    await page.route('https://registry.npmjs.org/tdesign-vue-next', route => route.fulfill({ json: { versions: { '1.21.1': {} } } }));
    await page.locator('.version-select__version .t-select').first().click();
    const input = page.getByPlaceholder('包名@版本、pkg.pr.new 链接或 npm i 包名');
    const submit = page.getByRole('button', { name: '导入', exact: true });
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

  test('页头显示 PR 链接时保持框架选择器的尺寸和位置', async (t) => {
    const snapshot = {
      framework: 'react',
      source: 'export default () => null',
      panels: [{ id: 1, version: '1.19.0' }],
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
    };
    const review = {
      repo: 'Tencent/tdesign-react',
      number: 123456,
      title: 'Slider',
      base: 'develop',
      baseSha: 'a'.repeat(40),
      headSha: 'b'.repeat(40),
    };
    const plain = await workspace(t, shareHash(snapshot));
    const linked = await workspace(t, shareHash({ ...snapshot, review }));
    const field = '.workspace-header__framework-field .t-select';
    const link = linked.getByRole('link', { name: 'PR #123456' });
    await link.waitFor();

    for (const width of [320, 360, 385, 390, 660, 661, 720, 896, 1023, 1024, 1160, 1200, 1440]) {
      const viewport = { width, height: 844 };
      await Promise.all([plain.setViewportSize(viewport), linked.setViewportSize(viewport)]);
      const select = (await linked.locator(field).boundingBox())!;
      assert.deepEqual(select, (await plain.locator(field).boundingBox())!);
      assert.equal(select!.height, 32);
      assert.ok(await linked.locator(field).locator('input').evaluate(node => node.scrollWidth <= node.clientWidth));
      const pr = (await link.boundingBox())!;
      assert.equal(pr!.y + pr!.height / 2, select!.y + select!.height / 2);
      assert.ok(pr!.x >= select!.x + select!.width);
      assert.ok(await link.getByText('PR #123456').evaluate(node => node.scrollWidth <= node.clientWidth));

      const [logo, theme, guide, source, run, share] = await Promise.all([
        linked.locator('.workspace-header__brand img'),
        linked.getByTitle('切换到深色主题'),
        linked.getByTitle('使用说明'),
        linked.getByRole('button', { name: '隐藏源码' }),
        linked.getByRole('button', { name: '运行示例' }),
        linked.getByRole('button', { name: '分享', exact: true }),
      ].map(control => control.boundingBox()));

      assert.equal(theme!.y + theme!.height / 2, select!.y + select!.height / 2);
      assert.equal(theme!.y, guide!.y);
      assert.ok(pr!.x + pr!.width <= theme!.x);
      assert.ok(theme!.x + theme!.width <= guide!.x);
      assert.equal(source!.y, run!.y);
      assert.equal(run!.y, share!.y);
      if (width < 1024) {
        assert.ok(source!.y >= select!.y + select!.height);
        assert.equal(source!.x, logo!.x);
        assert.equal(run!.x + run!.width, guide!.x + guide!.width);
      } else {
        assert.equal(source!.y, select!.y);
      }
    }
  });

  test('手机对比工具栏按列对齐，手机与桌面的状态宽度保持稳定', async (t) => {
    const page = await workspace(t, '?framework=vue-next', { width: 320, height: 844 });
    await page.getByText('暂无差异', { exact: true }).waitFor();

    const run = page.getByRole('button', { name: '重新运行' });
    const guide = page.getByRole('button', { name: '使用说明' });
    const theme = page.getByTitle('切换到深色主题');
    const source = page.getByRole('button', { name: '隐藏源码' });
    const add = page.getByRole('button', { name: '添加面板' });
    const share = page.getByRole('button', { name: '分享', exact: true });
    const framework = page.locator('.workspace-header__framework-field .t-select');
    const sync = page.getByRole('switch', { name: '同步操作' });
    const markers = page.getByRole('switch', { name: '标记差异' });
    const record = page.getByRole('button', { name: '开始录制' });
    const help = '.comparison-toolbar__help';
    const hints: [Locator, Locator, string][] = [
      [sync, page.locator('.comparison-toolbar__sync').locator(help), '其它面板跟随主面板操作'],
      [markers, page.locator('.comparison-toolbar__markers').locator(help), '以主面板为基准进行对比'],
      [record, page.locator('.comparison-toolbar__replay').locator(help), '记录预览操作，用于一键复现'],
    ];

    async function assertSameRow(first: Locator, second: Locator) {
      const [a, b] = await Promise.all([first.boundingBox(), second.boundingBox()]);
      assert.ok(a && b);
      assert.ok(Math.abs(a.y + a.height / 2 - b.y - b.height / 2) <= 2);
      const gap = b.x - a.x - a.width;
      assert.ok(gap >= 0);
      return gap;
    }

    const summary = page.locator('.comparison-toolbar__summary');
    // 空闲工具栏只保留录制按钮
    assert.equal(await page.locator('.comparison-toolbar').getByRole('button').count(), 1);

    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const [, icon] of hints) {
        assert.equal(await icon.isVisible(), false);
      }

      const [syncBox, markersBox] = await Promise.all([sync.boundingBox(), markers.boundingBox()]);
      assert.ok(syncBox!.y < markersBox!.y);

      const rows = [
        [page.locator('.workspace-header__brand img'), framework, theme, guide],
        [source, add, share, run],
        [record],
        [sync],
        [markers],
      ];
      let previousRow = -1;

      for (const row of rows) {
        for (let i = 1; i < row.length; i++) {
          await assertSameRow(row[i - 1], row[i]);
        }

        const { y } = (await row[0].boundingBox())!;
        assert.ok(y > previousRow);
        previousRow = y;
      }

      for (const button of [source, add, run, share]) {
        const [box, icon, label] = await Promise.all([button.boundingBox(), button.locator('.t-icon').boundingBox(), button.locator('.t-button__text').boundingBox()]);
        assert.ok(box && icon && label);
        assert.ok(box.height >= 44);
        assert.ok(icon.height < box.height && icon.y + icon.height <= label.y);
        assert.ok(Math.abs(icon.x + icon.width / 2 - label.x - label.width / 2) <= 1);
        assert.ok(label.x >= box.x && label.x + label.width <= box.x + box.width);
      }

      const [runBox, shareBox] = await Promise.all([run.boundingBox(), share.boundingBox()]);
      assert.ok(runBox && shareBox);
      assert.ok(runBox.x > shareBox.x + shareBox.width);
      assert.ok(await page.locator('html').evaluate(node => node.scrollWidth === node.clientWidth));

      const summaryBox = await summary.boundingBox();
      assert.ok(summaryBox!.y >= markersBox!.y + markersBox!.height);
    }

    await page.setViewportSize({ width: 1440, height: 844 });
    const [desktopMarkers, desktopSync, desktopRecord] = await Promise.all([markers.boundingBox(), sync.boundingBox(), record.boundingBox()]);
    assert.ok(desktopMarkers && desktopSync && desktopRecord);
    assert.ok(desktopRecord.x < desktopSync.x && desktopSync.x < desktopMarkers.x);
    for (const [control, icon, tooltip] of hints) {
      await assertSameRow(control, icon);
      await icon.hover();
      await page.getByText(tooltip, { exact: true }).waitFor();
    }

    const gaps = [];

    for (const [before, after] of [[source, add], [add, share], [share, run]]) {
      gaps.push(await assertSameRow(before, after));
    }

    assert.ok(gaps.every(gap => gap > 0));
    assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1);
    await assertSameRow(guide, source);
    await assertSameRow(theme, guide);

    await page.setViewportSize({ width: 390, height: 844 });
    await sync.click();
    await markers.click();
    await share.click();
    const snapshot = readShare(await page.locator('.t-dialog textarea').inputValue());
    assert.equal(snapshot.syncEnabled, false);
    assert.equal(snapshot.visualDiff, false);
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
    const runtimePrefix = page.locator('.version-select__label', { has: page.locator('.version-select__runtime') }).locator('> span').first();
    assert.equal(await runtimePrefix.innerText(), 'Vue');
    await page.locator('.version-select__version .t-select').last().click();
    await page.locator('.version-select__package-input:visible').fill('@tdesign-vue-next/chat@0.7.0');
    await page.getByRole('button', { name: '导入', exact: true }).click();
    await page.getByText('0.7.0', { exact: true }).first().waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.workspace-header__framework-field .t-select').click();
    await page.locator('.t-select-option:visible').filter({ hasText: 'React' }).click();
    await page.waitForURL('**/?framework=react');
    assert.equal(await runtimePrefix.innerText(), 'React');
  });

  test('每次进入带录制的分享页提示一次，不自动运行', async (t) => {
    const action = { type: 'click', button: 0, buttons: 0, detail: 1, x: 0.5, y: 0.5, target: 'background' };
    const snapshot = {
      framework: 'vue-next',
      source: '<template>shared</template>',
      panels: [{ id: 1, version: '1.21.1' }],
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
      recording: { enabled: false, primaryId: 1, steps: [{ delay: 10, action }] },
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
    await page.goto(workspaceUrl('') + shareHash({ ...snapshot, source: '<template>another</template>' }));
    await tip.waitFor();
    assert.equal(await page.locator('iframe').count(), 0);
    await page.getByText('运行并复现', { exact: true }).click();
    await page.getByText('一键复现', { exact: true }).waitFor();
    await tip.waitFor({ state: 'hidden' });
  });
});
