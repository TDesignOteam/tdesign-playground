import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { example, readShare, shareHash, workspace, workspaceUrl } from './helpers/workspace';

import type { Page } from 'playwright-core';

async function mockPreviewPackage(page: Page, script: string) {
  const requests: string[] = [];

  await page.route(/^https:\/\/esm\.sh\//, (route) => {
    const url = route.request().url();
    requests.push(url);
    if (url.includes('package.json')) {
      return route.fulfill({ json: {
        name: 'tdesign-react',
        version: '1.19.1',
      } });
    }

    if (url.includes('.css')) {
      return route.fulfill({
        contentType: 'text/css',
        body: 'body{}',
      });
    }
    return route.fulfill({
      contentType: 'application/javascript',
      body: script,
    });
  });
  return requests;
}

describe('share', () => {
  test('面板达到上限时不能添加，删除后可以继续添加和分享', async (t) => {
    const page = await example(t);
    const add = page.getByRole('button', { name: '添加面板' });
    await add.click();
    assert.ok(await add.isDisabled());
    await page.getByTitle('更多面板操作').first().click();
    await page.getByText('隐藏面板', { exact: true }).click();
    await page.getByText('隐藏面板', { exact: true }).waitFor({ state: 'detached' });
    assert.ok(await add.isDisabled());
    await page.getByTitle('更多面板操作').last().click();
    await page.getByText('删除面板', { exact: true }).click();
    await page.locator('[data-preview-id="3"]').waitFor({ state: 'detached' });
    assert.ok(await add.isEnabled());
    await add.click();
    assert.ok(await add.isDisabled());
    await page.getByRole('button', {
      name: '分享',
      exact: true,
    }).click();
    assert.match(await page.locator('.t-dialog textarea').inputValue(), /#share=/);
  });

  test('缺少框架的分享由源码识别，重新分享补全框架', async (t) => {
    const snapshot = {
      source: 'import React from \'react\'; export default () => <div>Example</div>',
      panels: [{
        id: 1,
        version: '1.0.0',
      }, {
        id: 2,
        version: '1.0.1',
      }],
      primaryId: 2,
      syncEnabled: false,
      visualDiff: false,
      theme: 'light',
    };
    const page = await workspace(t, '?framework=vue');
    await page.evaluate(() => globalThis.localStorage.setItem('tdesign-playground-framework', 'vue'));
    await page.goto(workspaceUrl(shareHash(snapshot)));
    await page.getByText('Demo.tsx').waitFor();
    await page.getByText('运行示例', { exact: true }).waitFor();
    assert.equal(await page.locator('iframe').count(), 0);
    assert.equal(await page.locator('.cm-content').innerText(), snapshot.source);
    await page.getByText('分享', { exact: true }).click();
    const shared = readShare(await page.locator('.t-dialog textarea').inputValue());

    assert.deepEqual(shared, {
      ...snapshot,
      framework: 'react',
    });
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
      : route.fulfill({ json: {
          versions: { '1.19.1': {} },
          'dist-tags': { latest: '1.19.1' },
        } }));
    const hash = shareHash({
      framework: 'react',
      source: 'export default function Demo(){return <div>Ready</div>}',
      panels: [{
        id: 1,
        version: '1.19.1',
      }, {
        id: 2,
        version: 'latest',
      }],
      primaryId: 1,
      syncEnabled: true,
      theme: 'light',
      visualDiff: false,
    });

    await page.goto(workspaceUrl('?framework=vue&pr=42' + hash));
    await page.getByText('Demo.tsx').waitFor();
    await page.getByText('运行示例', { exact: true }).click();
    await page.locator('[data-preview-id="2"]').getByText(/无法解析 latest/).waitFor();
    await page.locator('iframe').first().contentFrame().getByText('Ready').waitFor();
    await page.getByText('重试', { exact: true }).click();
    await page.frameLocator('[data-preview-id="2"] iframe').getByText('Ready').waitFor();
    await page.getByText('分享', { exact: true }).click();
    const url = new URL(await page.locator('.t-dialog textarea').inputValue());
    assert.equal(url.search, '');
    const data = readShare(url);
    assert.equal(data.framework, 'react');
    assert.deepEqual(data.panels.map(panel => panel.version), ['1.19.1', '1.19.1']);
  });

  test('分享页还原源码不会加载预览包，主动运行后异常仅影响对应面板', async (t) => {
    const page = await workspace(t, '?pr=123');
    const requests = await mockPreviewPackage(page, 'throw new Error("预览包异常" + "x".repeat(5000))');
    const hash = shareHash({
      framework: 'react',
      source: 'export default () => <div>Shared</div>',
      panels: [{
        id: 1,
        version: 'https://pkg.pr.new/Tencent/tdesign-react/tdesign-react@abcdef1',
      }, {
        id: 2,
        version: '1.19.1',
      }],
      primaryId: 1,
      syncEnabled: true,
      theme: 'light',
      visualDiff: false,
    });

    await page.goto(workspaceUrl(hash));
    await page.locator('.editor-panel__bar--header .t-icon-file-restore').click();
    await page.locator('.cm-content').getByText(/打开 Demo/).first().waitFor();
    const run = page.getByText('运行示例', { exact: true });
    assert.ok(await run.isVisible());
    assert.deepEqual(requests, []);
    assert.equal(page.frames().length, 1);
    await run.click();
    const error = page.locator('[data-preview-id="1"] pre');
    assert.match(await error.innerText(), /预览包异常/);
    await page.frameLocator('[data-preview-id="2"] iframe').getByText('打开 Demo').click();
    assert.equal(page.frames().length, 2);
  });

  test('非录制面板解析最新版本后，直接转发保留录制且不运行示例', async (t) => {
    const page = await workspace(t, '?pr=123');

    await page.route('https://registry.npmjs.org/tdesign-react', route => route.fulfill({
      json: {
        versions: { '1.19.1': {} },
        'dist-tags': { latest: '1.19.1' },
      },
    }));
    const action = {
      type: 'click',
      button: 0,
      buttons: 0,
      detail: 1,
      x: 0.5,
      y: 0.5,
      target: 'background',
    };
    const recording = {
      enabled: false,
      primaryId: 1,
      steps: [{
        delay: 0,
        action,
      }],
    };

    await page.goto(workspaceUrl(shareHash({
      framework: 'react',
      source: 'export default () => <div>Example</div>',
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
      visualDiff: false,
      recording,
    })));
    await page.getByText('跳过').click();
    await page.getByText('分享', { exact: true }).click();
    const data = readShare(await page.locator('.t-dialog textarea').inputValue());
    assert.equal(data.panels[1].version, '1.19.1');
    assert.deepEqual(data.recording, recording);
    assert.equal(await page.locator('iframe').count(), 0);
  });

  test('页头按仓库和编号去重展示 PR，没有评审信息时不显示悬浮提示', async (t) => {
    const snapshot = {
      framework: 'react',
      panels: [{
        id: 1,
        prNumber: 123456,
        version: 'https://pkg.pr.new/tdesign-react@abcdef1',
      }, {
        id: 2,
        version: 'https://pkg.pr.new/tdesign-react@123456',
      }, {
        extensions: ['https://pkg.pr.new/Tencent/tdesign-icons/tdesign-icons-react@123456'],
        id: 3,
        version: '1.19.1',
      }],
      primaryId: 1,
      source: 'export default () => <div>Shared</div>',
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
    };
    const page = await workspace(t, shareHash(snapshot));
    const pr = 'https://github.com/Tencent/tdesign-react/pull/123456';
    const links = page.getByRole('banner').getByRole('link', { name: /^PR #/ });
    await page.locator(`[data-preview-id="1"] a[href="${pr}"]`).waitFor();
    assert.deepEqual(await links.evaluateAll(nodes => nodes.map(node => node.getAttribute('href'))), [
      pr,
      'https://github.com/Tencent/tdesign-icons/pull/123456',
    ]);

    await page.clock.install();
    await links.first().hover();
    await page.clock.runFor(500);
    assert.equal(await page.locator('.t-tooltip:visible').count(), 0);

    await page.getByText('分享', { exact: true }).click();
    const shared = readShare(await page.locator('.t-dialog textarea').inputValue());
    assert.deepEqual(shared, snapshot);
    assert.equal(await page.locator('.t-dialog').getByRole('checkbox').count(), 0);
  });

  test('同一 PR 优先展示分享中的评审信息，预览仍加载面板固定的提交', async (t) => {
    const review = {
      base: 'main',
      baseSha: 'a'.repeat(40),
      headSha: 'b'.repeat(40),
      number: 12,
      repo: 'Tencent/tdesign-react',
      title: 'Update button',
    };
    const page = await workspace(t, shareHash({
      framework: 'react',
      panels: [{
        id: 1,
        prNumber: review.number,
        version: 'https://pkg.pr.new/tdesign-react@abcdef1',
      }],
      primaryId: 1,
      review,
      source: 'import {Button} from "tdesign-react"; export default () => <Button>Ready</Button>',
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
    }));
    const header = page.getByRole('banner');
    const guide = header.getByRole('link', { name: '使用说明' });
    assert.equal(await guide.evaluate((link: HTMLAnchorElement) => link.href), workspaceUrl('guide/#replay'));
    const link = header.getByRole('link', { name: /^PR #/ });
    await link.hover();
    await page.getByText(review.title, { exact: true }).waitFor();

    const requests = await mockPreviewPackage(page, 'module.exports = { Button: "button" }');
    await page.getByText('运行示例', { exact: true }).click();
    await page.frameLocator('iframe').getByRole('button', { name: 'Ready' }).waitFor();
    assert.ok(requests.length > 0);
    for (const url of requests) {
      assert.match(url, /@abcdef1\//);
    }
  });

  test('默认固定实际加载的图标版本，可改为分享原配置', async (t) => {
    const page = await workspace(t, '?pr=123');
    const request = Promise.withResolvers<void>();

    await page.route('https://registry.npmjs.org/tdesign-icons-react/latest', async (route) => {
      await request.promise;
      await route.fulfill({ json: {
        name: 'tdesign-icons-react',
        version: '0.6.12',
      } });
    });
    await page.route('https://cdn.jsdelivr.net/npm/tdesign-icons-react@0.6.12/dist/index.min.js', route => route.fulfill({
      contentType: 'application/javascript',
      body: 'module.exports = { label: \'Ready\' }',
    }));
    await page.goto(workspaceUrl(shareHash({
      framework: 'react',
      source: 'import {label} from \'tdesign-icons-react\';export default () => <div>{label}</div>',
      panels: [{
        id: 1,
        version: '1.19.1',
      }],
      primaryId: 1,
      syncEnabled: false,
      theme: 'light',
      visualDiff: false,
    })));
    await page.getByText('运行示例', { exact: true }).click();
    const share = page.getByText('分享', { exact: true });
    const link = page.locator('.t-dialog textarea');
    const pin = page.getByText('固定依赖版本', { exact: true });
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
    await page.getByRole('button', { name: '固定依赖版本说明' }).hover();
    await page.getByText('锁定本次加载的图标包版本', { exact: true }).waitFor();
    await pin.click();
    await page.waitForFunction(original => globalThis.document.querySelector<HTMLTextAreaElement>('.t-dialog textarea')!.value !== original, url);
    assert.equal(readShare(await link.inputValue()).panels[0].iconVersion, undefined);
  });
});
