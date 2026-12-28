import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { reactRuntimeFiles } from '@playground/common/runtime';

import type { Page } from 'playwright-core';

const runtimeRequire = createRequire(new URL('../../../packages/playground/package.json', import.meta.url));

export async function routeReact(page: Page, majors: number[]) {
  const entries = await Promise.all(majors.map(async (major) => {
    const resolve = createRequire(new URL(`../fixtures/react/${major}/package.json`, import.meta.url));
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

    const files = reactRuntimeFiles(react.version, {
      objectAssign,
      scheduler: dom.dependencies.scheduler,
    });
    const scripts = await Promise.all(files.map(async ({ file, packageName, version }) => {
      const manifest = manifests[packageName];
      const body = await readFile(join(dirname(manifest), file), 'utf8');

      return [`${packageName}@${version}/${file}`, {
        body,
        version: resolve(manifest).version,
      }] as const;
    }));

    return [
      [`react@${react.version}/package.json`, {
        body: JSON.stringify(react),
        version: react.version,
      }],
      [`react-dom@${dom.version}/package.json`, {
        body: JSON.stringify(dom),
        version: dom.version,
      }],
      ...scripts,
    ] as const;
  }));
  const files = new Map<string, {
    body: string;
    version: string;
  }>(entries.flat());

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

export async function routeVue27(page: Page) {
  const files = new Map(await Promise.all([
    ['vue@2.7.16/dist/vue.runtime.min.js', 'vue27/dist/vue.runtime.min.js'],
    ['tdesign-vue@1.17.1-naruto/dist/tdesign.min.js', 'tdesign-vue27/dist/tdesign.min.js'],
    ['tdesign-vue@1.17.1-naruto/dist/tdesign.min.css', 'tdesign-vue27/dist/tdesign.min.css'],
  ].map(async ([path, local]) => [path, await readFile(runtimeRequire.resolve(local), 'utf8')] as const)));

  await page.route('https://cdn.jsdelivr.net/npm/**', (route) => {
    const path = new URL(route.request().url()).pathname.slice('/npm/'.length);
    const body = files.get(path);
    if (body === undefined) return route.abort();
    return route.fulfill({
      body,
      contentType: path.endsWith('.css') ? 'text/css' : 'application/javascript',
    });
  });
  await page.route('https://registry.npmjs.org/tdesign-vue', route => route.fulfill({
    json: {
      'dist-tags': { latest: '1.17.1' },
      versions: {
        '1.17.1': {},
        '1.17.1-naruto': {},
      },
    },
  }));
}
