import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { gunzipSync, gzipSync } from 'node:zlib';

import { chromium } from 'playwright-core';
import { preview } from 'vite';

import { markdown } from '../../../packages/playground/vite/markdown';

import type { TestContext } from 'node:test';
import type { Browser, Page } from 'playwright-core';
import type { PreviewServer } from 'vite';
import type { ShareSnapshot } from '@playground/core/modules/share';

let browser: Browser;
let server: PreviewServer;

before(async () => {
  server = await preview({
    configFile: false,
    base: process.env.BASE_PATH ?? '/',
    plugins: [markdown],
    preview: {
      host: '127.0.0.1',
      port: 0,
    },
  });
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await server?.close();
});

export function workspaceUrl(query = '') {
  return server.resolvedUrls!.local[0] + query;
}

export async function workspace(t: TestContext, query = '', viewport = {
  width: 1600,
  height: 940,
}) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  page.setDefaultTimeout(12_000);
  await page.goto(workspaceUrl(query));
  return page;
}

export function shareHash(snapshot: unknown) {
  return '#share=2.' + gzipSync(JSON.stringify(snapshot)).toString('base64url');
}

export function readShare(url: string | URL) {
  const payload = new URL(url).hash.slice('#share=2.'.length);
  return JSON.parse(gunzipSync(Buffer.from(payload, 'base64url')).toString()) as ShareSnapshot;
}

export async function confirmRecording(page: Page) {
  await page.locator('.t-dialog').getByText('开始录制').click();
  await page.getByText('结束录制', { exact: true }).waitFor();
}

export async function example(t: TestContext, syncEnabled = false, extensions?: string[]) {
  const snapshot = {
    framework: 'vue-next',
    panels: [1, 2].map(id => ({
      id,
      version: '1.21.1',
      extensions,
    })),
    primaryId: 1,
    syncEnabled,
    theme: 'light',
    visualDiff: false,
    source: `<template>
      <button @click="n++">Plus</button>
      <select v-model="freq"><option>80</option><option>280</option></select>
      <output data-diff="计数">{{n}}-{{freq}}</output>
    </template>
    <script setup>import {ref} from 'vue';const n=ref(0),freq=ref('80')</script>
    <style>button{color:red}@media(max-width:490px){button{color:blue}}</style>`,
  };
  const page = await workspace(t, shareHash(snapshot));
  const run = page.getByText('运行示例', { exact: true });
  await run.waitFor();
  assert.equal(page.frames().length, 1);
  await run.click();
  await page.locator('iframe').last().contentFrame().getByText('0-80').waitFor();
  return page;
}

export async function resizePreviews(page: Page) {
  const separator = page.getByTitle('拖动调整预览宽度，双击恢复等宽').first();
  // 手动坐标拖动需等待分隔条完成位移动画
  await separator.click({ trial: true });
  const { x, y, width } = (await separator.boundingBox())!;
  await page.mouse.move(x + width / 2, y + 70);
  await page.mouse.down();
  await page.mouse.move(x + 145, y + 70, { steps: 12 });
  await page.mouse.up();
  return x;
}

export async function runVue(t: TestContext, source: string, overrides: Partial<ShareSnapshot> = {}, beforeRun?: (page: Page) => Promise<unknown>) {
  const page = await workspace(t, shareHash({
    framework: 'vue-next',
    panels: [1, 2].map(id => ({
      id,
      version: '1.21.1',
    })),
    primaryId: 1,
    syncEnabled: false,
    theme: 'light',
    visualDiff: true,
    source,
    ...overrides,
  }));

  await beforeRun?.(page);
  await page.getByText('运行示例', { exact: true }).click();
  return page;
}
