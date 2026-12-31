import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { workspace, workspaceUrl } from './helpers/workspace';

describe('guide', () => {
  for (const file of ['SKILL.md', 'guide.md']) {
    test(`直接访问 ${file} 时按 UTF-8 显示原文`, async (t) => {
      const page = await workspace(t, file);
      const response = await page.request.get(page.url());
      assert.equal(await page.evaluate(() => document.characterSet), 'UTF-8');
      assert.equal((await page.locator('body').innerText()).trim(), (await response.text()).trim());
    });
  }

  test('Agent 示例指向当前站点的自动化入口，保留端口和部署路径', async (t) => {
    const page = await workspace(t, 'SKILL.md?source=agent');
    const skill = await page.locator('body').innerText();
    assert.ok(skill.includes(workspaceUrl('?automation=1')));
    assert.doesNotMatch(skill, /{{\s*baseUrl\s*}}/);
  });

  test('说明页首屏读取工作区主题偏好，并跟随其它页面的偏好更新', async (t) => {
    const page = await workspace(t, '?framework=react');
    await page.getByTitle('切换到深色主题').click();
    await page.addInitScript(() => {
      const observer = new globalThis.MutationObserver(() => {
        if (!globalThis.document.body) return;

        globalThis.guideThemeAtBody = globalThis.document.documentElement.getAttribute('theme-mode');
        observer.disconnect();
      });

      observer.observe(globalThis.document, {
        childList: true,
        subtree: true,
      });
    });
    await page.goto(workspaceUrl('guide/'));
    await page.locator('html[theme-mode="dark"]').waitFor();
    assert.equal(await page.evaluate(() => globalThis.guideThemeAtBody), 'dark');

    const settings = await page.context().newPage();
    await settings.goto(workspaceUrl('?framework=react'));
    await settings.getByTitle('切换到浅色主题').click();
    await page.locator('html[theme-mode="light"]').waitFor();
    await settings.getByTitle('切换到深色主题').click();
    await page.locator('html[theme-mode="dark"]').waitFor();
    await settings.evaluate(() => globalThis.localStorage.clear());
    await page.locator('html[theme-mode="light"]').waitFor();
  });

  test('存储不可用时说明页使用默认主题，章节导航保持可用', async (t) => {
    const page = await workspace(t, 'guide/');

    await page.addInitScript(() => {
      Object.defineProperty(globalThis, 'localStorage', {
        get() {
          throw new Error('存储不可用');
        },
      });
    });
    await page.reload();
    await page.locator('html[theme-mode="light"]').waitFor();
    await page.locator('.guide-nav a[href="#versions"]').click();
    assert.equal(new URL(page.url()).hash, '#versions');
  });

  test('工作区链接在新标签页打开快速开始，说明页目录可切换章节', async (t) => {
    const editor = await workspace(t, '?framework=react');
    const guide = editor.getByRole('link', { name: '使用说明' });
    assert.equal(await guide.evaluate((link: HTMLAnchorElement) => link.href), workspaceUrl('guide/#start'));
    const popup = editor.waitForEvent('popup');
    await guide.click();
    const page = await popup;
    await page.locator('#start').waitFor();
    assert.equal(page.url(), workspaceUrl('guide/#start'));

    await page.goto(workspaceUrl('guide/#sync'));
    await page.locator('#sync').waitFor();

    const links = page.locator('.guide-nav a');
    await links.filter({ hasText: '版本与依赖' }).click();
    assert.equal(new URL(page.url()).hash, '#versions');
    await page.locator('#versions').waitFor();
  });

  test('手机说明页可展开目录并跳转，Escape 收起后跨断点仍可用', async (t) => {
    const page = await workspace(t, 'guide/#sync', {
      width: 390,
      height: 844,
    });
    const menu = page.locator('.guide-nav');
    const toggle = menu.locator('summary');
    const links = menu.locator('a');
    await links.first().waitFor({ state: 'hidden' });
    await page.locator('#sync').waitFor();

    await toggle.click();
    await links.filter({ hasText: '操作录制与复现' }).click();
    assert.equal(new URL(page.url()).hash, '#replay');
    await links.first().waitFor({ state: 'hidden' });

    await toggle.click();
    await page.keyboard.press('Escape');
    await links.first().waitFor({ state: 'hidden' });

    await page.setViewportSize({
      width: 1000,
      height: 844,
    });
    await links.first().waitFor();
    await page.setViewportSize({
      width: 320,
      height: 844,
    });
    await links.first().waitFor({ state: 'hidden' });
    await toggle.click();
    await links.filter({ hasText: '快速开始' }).click();
    assert.equal(new URL(page.url()).hash, '#start');
    await links.first().waitFor({ state: 'hidden' });
  });

  test('手机目录连续切换和跨断点后仍保持可用', async (t) => {
    const page = await workspace(t, 'guide/', {
      width: 390,
      height: 844,
    });
    const menu = page.locator('.guide-nav');
    const toggle = menu.locator('summary');
    const popup = menu.locator('nav');
    await toggle.click();
    await popup.waitFor();
    await toggle.click();
    await popup.waitFor({ state: 'hidden' });

    await toggle.evaluate((button: HTMLElement) => {
      button.click();
      button.click();
      button.click();
    });
    await popup.waitFor();

    await toggle.click();
    await page.setViewportSize({
      width: 1000,
      height: 844,
    });
    await popup.waitFor();

    await page.setViewportSize({
      width: 390,
      height: 844,
    });
    await popup.waitFor({ state: 'hidden' });
    await toggle.click();
    await popup.waitFor();
    await toggle.click();
    await popup.waitFor({ state: 'hidden' });
  });
});
