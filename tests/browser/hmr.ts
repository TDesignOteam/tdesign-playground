import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';

import { chromium } from 'playwright-core';
import { createServer } from 'vite';

import type { Page } from 'playwright-core';

test('开发服务恢复连接并在预览重建后保留工作区样式', async (t) => {
  const server = await createServer({
    configFile: 'apps/tdesign/vite.config.ts',
    server: { host: '127.0.0.1', port: 0 },
  });

  t.after(() => server.close());
  await server.listen();

  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  t.after(() => browser.close());

  async function waitForConnection(page: Page) {
    const socket = await page.waitForEvent('websocket');
    await socket.waitForEvent('framereceived', { timeout: 12_000 });
  }

  const pages = await Promise.all(['', 'guide/'].map(async (path) => {
    const page = await browser.newPage();
    page.setDefaultTimeout(12_000);
    await Promise.all([waitForConnection(page), page.goto(server.resolvedUrls!.local[0] + path)]);
    await page.locator('h1').first().waitFor();
    return page;
  }));

  assert.equal(server.ws.clients.size, pages.length);
  const reconnected = pages.map(waitForConnection);

  for (const client of server.ws.clients) {
    client.socket.terminate();
  }

  await Promise.all(reconnected);
  assert.equal(server.ws.clients.size, pages.length);

  const page = pages[0];
  const reload = page.waitForEvent('load');
  server.watcher.emit('change', resolve('packages/playground/src/iframe/index.ts'));
  await reload;
  await page.locator('h1').first().waitFor();

  const uno = await server.moduleGraph.getModuleByUrl('/__uno.css');
  assert.ok(uno);
  server.moduleGraph.invalidateModule(uno);
  await page.reload();
  await page.locator('h1').first().waitFor();

  const styles = await page.evaluate(() => {
    const title = globalThis.document.querySelector('h1')!;
    const root = getComputedStyle(globalThis.document.documentElement);
    const element = globalThis.document.createElement('div');
    element.className = 'flex gap-td-4';
    globalThis.document.body.append(element);
    const result = {
      fontSize: getComputedStyle(title).fontSize,
      fontWeight: getComputedStyle(title).fontWeight,
      gap: getComputedStyle(element).gap,
      titleSize: root.getPropertyValue('--td-font-size-title-extraLarge').trim(),
      spacing: root.getPropertyValue('--td-size-4').trim(),
    };

    element.remove();
    return result;
  });

  assert.equal(styles.fontSize, styles.titleSize);
  assert.equal(styles.fontWeight, '600');
  assert.equal(styles.gap, styles.spacing);
});
