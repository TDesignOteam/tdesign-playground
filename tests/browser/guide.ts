import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { workspace, workspaceUrl } from './helpers/workspace';

describe('guide', () => {
  test('说明页首屏读取工作区主题偏好，并跟随其它页面的偏好更新', async (t) => {
    const page = await workspace(t, '?framework=react');
    await page.getByTitle('切换到深色主题').click();
    await page.addInitScript(() => {
      const observer = new globalThis.MutationObserver(() => {
        if (!globalThis.document.body) return;

        globalThis.guideThemeAtBody = globalThis.document.documentElement.getAttribute('theme-mode');
        observer.disconnect();
      });

      observer.observe(globalThis.document, { childList: true, subtree: true });
    });
    await page.goto(workspaceUrl('guide/'));
    await page.locator('html[theme-mode="dark"]').waitFor();
    assert.equal(await page.evaluate(() => globalThis.guideThemeAtBody), 'dark');
    assert.equal(await page.evaluate(() => globalThis.getComputedStyle(globalThis.document.documentElement).colorScheme), 'dark');
    assert.equal(await page.getByRole('button', { name: /切换.*主题/ }).count(), 0);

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

  test('说明页首章锚点从页面顶部开始，后续章节避开固定页头', async (t) => {
    const page = await workspace(t, 'guide/#start');
    assert.equal(await page.evaluate(() => globalThis.scrollY), 0);

    await page.goto(workspaceUrl('guide/#sync'));
    const heading = (await page.locator('#sync').boundingBox())!;
    const header = (await page.locator('.guide-header').boundingBox())!;
    assert.ok(heading.y >= header.y + header.height);
    assert.ok(heading.y < 940);
  });

  test('说明页目录仅用于章节跳转，初始和滚动后保持中性样式', async (t) => {
    const page = await workspace(t, 'guide/');
    const links = page.locator('.guide-nav a');
    const styles = () => links.evaluateAll(items => items.map((item) => {
      const style = globalThis.getComputedStyle(item);
      return [style.backgroundColor, style.color, style.fontWeight].join(';');
    }));

    assert.equal(new Set(await styles()).size, 1);

    await links.filter({ hasText: '版本与依赖' }).click();
    assert.equal(new URL(page.url()).hash, '#versions');
    const heading = (await page.locator('#versions').boundingBox())!;
    const header = (await page.locator('.guide-header').boundingBox())!;
    assert.ok(heading!.y >= header!.y + header!.height);
    assert.ok(heading!.y < 940);

    await page.mouse.move(0, 0);
    await page.evaluate(() => globalThis.scrollTo(0, globalThis.document.documentElement.scrollHeight));
    await page.locator('.guide-nav').evaluate(element => Promise.allSettled(element.getAnimations({ subtree: true }).map(animation => animation.finished)));
    assert.equal(new Set(await styles()).size, 1);
  });

  test('手机说明页两端排列页头操作，目录选中和按 Escape 后收起，跨断点保持可用', async (t) => {
    const page = await workspace(t, 'guide/#sync', { width: 390, height: 844 });
    const menu = page.locator('.guide-nav');
    const toggle = menu.locator('summary');
    const links = menu.locator('a');
    await links.first().waitFor({ state: 'hidden' });
    assert.equal((await toggle.textContent())!.trim(), '目录');

    const actions = page.locator('.guide-header__actions');
    const container = (await actions.boundingBox())!;
    const left = (await actions.locator('a').first().boundingBox())!;
    const right = (await actions.locator('a').last().boundingBox())!;
    assert.equal(left!.x, container!.x);
    assert.equal(right!.x + right!.width, container!.x + container!.width);

    const heading = (await page.locator('#sync').boundingBox())!;
    const bar = (await toggle.boundingBox())!;
    assert.ok(heading!.y >= bar!.y + bar!.height);
    assert.ok(heading!.y < 844);

    await toggle.click();
    await links.filter({ hasText: '操作录制与复现' }).click();
    assert.equal(new URL(page.url()).hash, '#replay');
    await links.first().waitFor({ state: 'hidden' });

    await toggle.click();
    await page.keyboard.press('Escape');
    await links.first().waitFor({ state: 'hidden' });
    assert.ok(await toggle.evaluate(element => element === globalThis.document.activeElement));

    await page.setViewportSize({ width: 1000, height: 844 });
    await links.first().waitFor();
    await page.setViewportSize({ width: 320, height: 844 });
    await links.first().waitFor({ state: 'hidden' });
    await toggle.click();
    await links.filter({ hasText: '快速开始' }).click();
    assert.equal(new URL(page.url()).hash, '#start');
    await links.first().waitFor({ state: 'hidden' });
    assert.ok(await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth));
  });

  test('手机目录按标准动效完成展开收起，连续切换和跨断点不会保留过期状态', async (t) => {
    const page = await workspace(t, 'guide/', { width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const menu = page.locator('.guide-nav');
    const toggle = menu.locator('summary');
    const popup = menu.locator('nav');
    const toggleMotion = () => toggle.evaluate((button: HTMLElement) => {
      button.click();
      const animations = globalThis.document.querySelector<HTMLElement>('.guide-nav__links')!.getAnimations();

      return animations.map((animation) => {
        animation.pause();
        return { duration: animation.effect!.getTiming().duration, frames: (animation.effect as KeyframeEffect).getKeyframes() };
      });
    });
    const finishMotion = () => popup.evaluate((element: HTMLElement) => element.getAnimations().forEach(animation => animation.finish()));
    const clipMotion = (animations: Awaited<ReturnType<typeof toggleMotion>>) => animations.find(animation => animation.frames.some(frame => frame.clipPath));

    const entering = clipMotion(await toggleMotion());
    assert.equal(entering!.duration, 200);
    assert.equal(entering!.frames[0].easing, 'cubic-bezier(0.38, 0, 0.24, 1)');
    await finishMotion();

    const leaving = clipMotion(await toggleMotion());
    assert.equal(leaving!.duration, 200);
    assert.equal(leaving!.frames[0].easing, 'cubic-bezier(0.38, 0, 0.24, 1)');
    assert.ok(await menu.evaluate((element: HTMLDetailsElement) => element.open));
    assert.ok(await popup.evaluate((element: HTMLElement) => element.inert));
    await finishMotion();
    await popup.waitFor({ state: 'hidden' });

    await toggle.evaluate((button: HTMLElement) => {
      button.click();
      button.click();
      button.click();
    });
    await finishMotion();
    await popup.waitFor();
    assert.equal(await popup.evaluate((element: HTMLElement) => element.inert), false);

    await toggleMotion();
    await page.setViewportSize({ width: 1000, height: 844 });
    await popup.waitFor();
    assert.equal(await popup.evaluate((element: HTMLElement) => element.inert), false);

    await page.setViewportSize({ width: 390, height: 844 });
    await popup.waitFor({ state: 'hidden' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await toggle.evaluate(element => globalThis.getComputedStyle(element, '::after').transitionDuration), '0s');
    assert.deepEqual(await toggleMotion(), []);
    await popup.waitFor();
    assert.deepEqual(await toggleMotion(), []);
    await popup.waitFor({ state: 'hidden' });
  });
});
