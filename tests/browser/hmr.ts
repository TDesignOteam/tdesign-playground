import assert from 'node:assert/strict';
import test from 'node:test';

import { chromium } from 'playwright-core';
import { createServer } from 'vite';

import type { Page } from 'playwright-core';

test('工作区和说明页在开发服务断线后自动恢复热更新', async (t) => {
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
});
