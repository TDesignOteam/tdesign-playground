import assert from 'node:assert/strict';
import test from 'node:test';

import { assetEntry, createAssetCache } from '../packages/playground/src/app/modules/preview/services/assetCache.ts';
import { matchesBundle, matchesRepository } from '../packages/playground/src/app/modules/preview/services/extensionImports.ts';
import { resolvePreviewPackage } from '../packages/playground/src/app/modules/preview/services/esm.ts';
import { extensionSource, parseExtension, resolveExtensions, toggleExtension, validExtensions } from '../packages/playground/src/common/extensions.ts';
import { project } from '../apps/tdesign/src/config.ts';

const environments = Object.fromEntries(project.environments.map(env => [env.framework, env]));

const CHAT_PACKAGE = '@tdesign-vue-next/chat';
const preview = 'https://pkg.pr.new/Tencent/tdesign-vue-next/@tdesign-vue-next/chat@7179';

test('Vue 3 Chat 支持默认版本、0.x 正式版和 PR 预览包', () => {
  const parse = source => parseExtension(source, environments['vue-next']);
  assert.equal(parse(CHAT_PACKAGE).path, CHAT_PACKAGE + '@latest');
  assert.equal(parse(CHAT_PACKAGE + '@0.7.0').path, CHAT_PACKAGE + '@0.7.0');
  assert.deepEqual(parse(preview), {
    name: CHAT_PACKAGE,
    title: 'Chat',
    style: 'es/style/index.css',
    libraryImport: 'es/config-provider/hooks',
    path: 'pr/Tencent/tdesign-vue-next/@tdesign-vue-next/chat@7179',
    href: 'https://github.com/Tencent/tdesign-vue-next/pull/7179',
    label: 'PR #7179',
    mutable: true,
  });
  assert.equal(parse(CHAT_PACKAGE + '@0.7.0').href, 'https://www.npmjs.com/package/@tdesign-vue-next/chat/v/0.7.0');
  assert.equal(parse(preview.replace('7179', '9ead37f')).href, 'https://github.com/Tencent/tdesign-vue-next/commit/9ead37f');
  assert.equal(parse(preview.replace('7179', '9ead37f')).label, '9ead37f');
});

test('Vue 3 Chat 拒绝跨框架和非官方来源', () => {
  assert.equal(parseExtension(preview, environments['react']), undefined);
  assert.equal(parseExtension(CHAT_PACKAGE, environments['vue']), undefined);
  for (const input of [null, 'vue', preview + '?x', preview + '/other', preview.replace('Tencent', 'other'), CHAT_PACKAGE + '@../foo']) {
    assert.equal(parseExtension(input, environments['vue-next']), undefined);
  }
});

test('不同框架独立选择官方包的正式版和 PR，每个包只选一个版本', () => {
  const web = 'https://pkg.pr.new/TDesignOteam/tdesign-web-components/@tdesign/web-components-chat@445';
  for (const framework of Object.keys(environments)) {
    const icons = 'tdesign-icons-' + framework;
    assert.equal(parseExtension(icons + '@0.4.10', environments[framework]).label, '0.4.10');
    assert.equal(parseExtension('https://pkg.pr.new/Tencent/tdesign-icons/' + icons + '@123', environments[framework]).href, 'https://github.com/Tencent/tdesign-icons/pull/123');
    assert.equal(parseExtension(web, environments[framework]).href, 'https://github.com/TDesignOteam/tdesign-web-components/pull/445');
    assert.ok(validExtensions([icons, web, '@tdesign/web-components@1.3.2'], environments[framework]));
    assert.ok(!validExtensions([icons, icons + '@0.4.9'], environments[framework]));
  }
  assert.ok(validExtensions(['@tdesign-react/chat@1.2.0', '@tdesign/shared@0.1.0'], environments['react']));
  for (const source of ['@tdesign-react/chat', 'tdesign-icons-vue', '@tdesign/../other', '@other/chat', web.replace('TDesignOteam', 'other')]) {
    assert.equal(parseExtension(source, environments['vue-next']), undefined);
  }
});

test('多个面板共享请求，PR 与 latest 五分钟后重取，固定提交和正式版缓存七天', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const cached = createAssetCache(4);
  const sources = [preview, CHAT_PACKAGE, preview.replace('7179', '9ead37f'), CHAT_PACKAGE + '@0.7.0'];
  let loads = 0;
  const read = source => cached(source, 0, async () => assetEntry(++loads, parseExtension(source, environments['vue-next']).mutable));
  await Promise.all([...sources, ...sources].map(read));
  assert.equal(loads, 4);
  now = 300_000;
  assert.deepEqual(await Promise.all(sources.map(read)), [5, 6, 3, 4]);
  now = 7 * 86_400_000;
  await Promise.all(sources.map(read));
  assert.equal(loads, 10);
});

test('不同面板同组单选，取消或移除后不再隐式请求 Chat，图标仍可内置加载', () => {
  const stable = CHAT_PACKAGE + '@0.7.0';
  const first = ['tdesign-icons-vue-next@0.4.11', stable];
  const second = toggleExtension(first, preview, environments['vue-next']);
  assert.deepEqual(second, [first[0], preview]);
  const resolve = sources => resolveExtensions(sources, [CHAT_PACKAGE], environments['vue-next']);
  assert.equal(resolve(first).selected[0].label, '0.7.0');
  assert.equal(resolve(second).selected[0].label, 'PR #7179');
  assert.deepEqual(resolve(toggleExtension(second, preview, environments['vue-next'])), { selected: [], missing: CHAT_PACKAGE });
  assert.deepEqual(resolveExtensions([], ['tdesign-icons-react'], environments['react']), { selected: [], missing: undefined });
  for (const name of ['@tdesign-react/chat', '@tdesign/web-components']) {
    assert.equal(resolveExtensions([], [name], environments['react']).missing, name);
  }
  assert.equal(resolveExtensions(first, [], environments['vue-next']).selected.length, 0);
});

test('简写、完整链接与显式 latest 使用同一候选值', () => {
  assert.equal(extensionSource(CHAT_PACKAGE, environments['vue-next']), CHAT_PACKAGE + '@latest');
  assert.equal(extensionSource(preview.replace('Tencent/tdesign-vue-next/', ''), environments['vue-next']), preview);
});

test('包仓库、版本、提交及 Hooks 子路径必须与请求匹配', () => {
  const repo = 'Tencent/tdesign-vue-next';
  const metadata = { name: CHAT_PACKAGE, repository: { url: 'git+https://github.com/' + repo + '.git' } };
  assert.ok(matchesRepository(metadata, CHAT_PACKAGE, repo));
  assert.ok(!matchesRepository(metadata, CHAT_PACKAGE, 'Tencent/tdesign-react'));
  assert.ok(!matchesRepository(metadata, '@tdesign/shared', repo));
  const path = 'pr/' + repo + '/' + CHAT_PACKAGE + '@9ead37f';
  assert.ok(matchesBundle(path, '/' + path + '/es2022/chat.bundle.mjs'));
  assert.ok(!matchesBundle(path, '/' + path + '1/es2022/chat.bundle.mjs'));
  assert.ok(!matchesBundle('pkg@1.0.0', '/pkg@1.0.1/es2022/pkg.bundle.mjs'));
  assert.ok(matchesBundle('pkg@latest', '/pkg@1.0.1/es2022/pkg.bundle.mjs'));
  assert.ok(!matchesBundle('pkg@1.0.0/es/hooks', '/pkg@1.0.0/es2022/pkg.bundle.mjs'));
});

test('pkg 清单必须来自对应包和提交，PR 解析后使用固定提交', async (t) => {
  const path = parseExtension(preview, environments['vue-next']).path;
  const pinned = path.replace('7179', '9ead37f');
  let name = CHAT_PACKAGE;
  t.mock.method(globalThis, 'fetch', async () => {
    const response = Response.json({ name, version: '0.7.0' });
    return Object.defineProperty(response, 'url', { value: 'https://esm.sh/' + pinned + '/package.json?raw' });
  });
  const resolve = source => resolvePreviewPackage(source, CHAT_PACKAGE, false);
  assert.deepEqual(await resolve(path), { commit: '9ead37f', version: '0.7.0' });
  await assert.rejects(resolve(path.replace('7179', 'abcdef0')), /提交地址/);
  name = '@tdesign-react/chat';
  await assert.rejects(resolve(path), /有效测试包/);
});
