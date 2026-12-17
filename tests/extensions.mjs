import assert from 'node:assert/strict';
import test from 'node:test';

import { assetEntry, createAssetCache } from '../src/app/modules/preview/services/assetCache.ts';
import { resolvePreviewPackage } from '../src/app/modules/preview/services/esm.ts';
import { createQueue, loadExtensionImports, matchesBundle, matchesRepository, prepareExtension } from '../src/app/modules/preview/services/extensionImports.ts';
import { extensionSource, parseExtension, resolveExtensions, toggleExtension, validExtensions } from '../src/common/extensions.ts';

const CHAT_PACKAGE = '@tdesign-vue-next/chat';
const preview = 'https://pkg.pr.new/Tencent/tdesign-vue-next/@tdesign-vue-next/chat@7179';

test('Vue 3 Chat 支持默认版本、0.x 正式版和 PR 预览包', () => {
  const parse = source => parseExtension(source, 'vue-next');
  assert.equal(parse(CHAT_PACKAGE).path, CHAT_PACKAGE + '@latest');
  assert.equal(parse(CHAT_PACKAGE + '@0.7.0').path, CHAT_PACKAGE + '@0.7.0');
  assert.deepEqual(parse(preview), {
    name: CHAT_PACKAGE,
    title: 'Chat',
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
  assert.equal(parseExtension(preview, 'react'), undefined);
  assert.equal(parseExtension(CHAT_PACKAGE, 'vue'), undefined);
  for (const input of [null, 'vue', preview + '?x', preview + '/other', preview.replace('Tencent', 'other'), CHAT_PACKAGE + '@../foo']) {
    assert.equal(parseExtension(input, 'vue-next'), undefined);
  }
});

test('不同框架独立选择官方包的正式版和 PR，每个包只选一个版本', () => {
  const web = 'https://pkg.pr.new/TDesignOteam/tdesign-web-components/@tdesign/web-components-chat@445';
  for (const framework of ['vue-next', 'vue', 'react']) {
    const icons = 'tdesign-icons-' + framework;
    assert.equal(parseExtension(icons + '@0.4.10', framework).label, '0.4.10');
    assert.equal(parseExtension('https://pkg.pr.new/Tencent/tdesign-icons/' + icons + '@123', framework).href, 'https://github.com/Tencent/tdesign-icons/pull/123');
    assert.equal(parseExtension(web, framework).href, 'https://github.com/TDesignOteam/tdesign-web-components/pull/445');
    assert.ok(validExtensions([icons, web, '@tdesign/web-components@1.3.2'], framework));
    assert.ok(!validExtensions([icons, icons + '@0.4.9'], framework));
  }
  assert.ok(validExtensions(['@tdesign-react/chat@1.2.0', '@tdesign/shared@0.1.0'], 'react'));
  for (const source of ['@tdesign-react/chat', 'tdesign-icons-vue', '@tdesign/../other', '@other/chat', web.replace('TDesignOteam', 'other')]) {
    assert.equal(parseExtension(source, 'vue-next'), undefined);
  }
});

test('多个面板共享请求，PR 与 latest 五分钟后重取，固定提交和正式版缓存七天', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const cached = createAssetCache(4);
  const sources = [preview, CHAT_PACKAGE, preview.replace('7179', '9ead37f'), CHAT_PACKAGE + '@0.7.0'];
  let loads = 0;
  const read = source => cached(source, 0, async () => assetEntry(++loads, parseExtension(source, 'vue-next').mutable));
  await Promise.all([...sources, ...sources].map(read));
  assert.equal(loads, 4);
  now = 300_000;
  assert.deepEqual(await Promise.all(sources.map(read)), [5, 6, 3, 4]);
  now = 7 * 86_400_000;
  await Promise.all(sources.map(read));
  assert.equal(loads, 10);
});

test('并发刷新等待旧请求并复用新结果，失败后可重试', async () => {
  const cached = createAssetCache(2);
  const load = async () => assetEntry('new', true);
  const old = cached('chat', 0, async () => assetEntry('old', true));
  const refresh = cached('chat', 1, load);
  const duplicate = cached('chat', 1, assert.fail);
  assert.deepEqual(await Promise.all([old, refresh, duplicate]), ['old', 'new', 'new']);
  assert.equal(await cached('chat', 0, assert.fail), 'new');
  await assert.rejects(cached('hooks', 0, async () => { throw new Error('offline'); }), /offline/);
  assert.equal(await cached('hooks', 0, load), 'new');
});

test('按静态导入递归加载兼容模块，忽略注释、字符串和外部地址，共享依赖仅请求一次', async () => {
  const entry = `
    // import "/node/comment.mjs"
    const text = 'import "/node/string.mjs"'
    import 'https://example.org/node/other.mjs'
    import '/node/../other.mjs'
    import '/node/process.mjs'
    import { Buffer } from '/node/buffer.mjs'
  `;
  const calls = [];
  const modules = await loadExtensionImports(entry, async (path) => {
    calls.push(path);
    return path === '/node/events.mjs' ? '' : 'import "/node/events.mjs"';
  });
  assert.equal(calls.length, 3);
  assert.deepEqual(Object.keys(modules), ['/node/events.mjs', '/node/process.mjs', '/node/buffer.mjs']);
  await assert.rejects(loadExtensionImports(entry, async () => entry), /循环依赖/);
});

test('不同面板同组单选，取消或移除后不再隐式请求 Chat，图标仍可内置加载', () => {
  const stable = CHAT_PACKAGE + '@0.7.0';
  const first = ['tdesign-icons-vue-next@0.4.11', stable];
  const second = toggleExtension(first, preview, 'vue-next');
  assert.deepEqual(second, [first[0], preview]);
  const resolve = sources => resolveExtensions(sources, [CHAT_PACKAGE], 'vue-next');
  assert.equal(resolve(first).selected[0].label, '0.7.0');
  assert.equal(resolve(second).selected[0].label, 'PR #7179');
  assert.deepEqual(resolve(toggleExtension(second, preview, 'vue-next')), { selected: [], missing: CHAT_PACKAGE });
  assert.deepEqual(resolveExtensions([], ['tdesign-icons-react'], 'react'), { selected: [], missing: undefined });
  for (const name of ['@tdesign-react/chat', '@tdesign/web-components']) {
    assert.equal(resolveExtensions([], [name], 'react').missing, name);
  }
  assert.equal(resolveExtensions(first, [], 'vue-next').selected.length, 0);
});

test('简写、完整链接与显式 latest 使用同一候选值', () => {
  assert.equal(extensionSource(CHAT_PACKAGE, 'vue-next'), CHAT_PACKAGE + '@latest');
  assert.equal(extensionSource(preview.replace('Tencent/tdesign-vue-next/', ''), 'vue-next'), preview);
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

test('共享下载只在最后一个面板离开时取消，取消后仍可重试', async () => {
  const cached = createAssetCache(2);
  const a = new AbortController();
  const b = new AbortController();
  let shared;
  const load = signal => new Promise((_, reject) => {
    shared = signal;
    signal.addEventListener('abort', () => reject(signal.reason));
  });
  const tasks = [a, b].map(owner => assert.rejects(cached('pkg', 0, load, owner.signal), { name: 'AbortError' }));
  await Promise.resolve();
  a.abort();
  assert.equal(shared.aborted, false);
  b.abort();
  assert.equal(shared.aborted, true);
  await Promise.all(tasks);
  assert.equal(await cached('pkg', 0, async () => assetEntry('ok', true)), 'ok');
});

test('转换并发最多两个，排队时取消不会创建 Worker', async () => {
  const schedule = createQueue(2);
  const controller = new AbortController();
  let running = 0;
  let peak = 0;
  const jobs = Array.from({ length: 5 }, (_, i) => schedule(i === 2 ? controller.signal : new AbortController().signal, async () => {
    peak = Math.max(peak, ++running);
    await Promise.resolve();
    running--;
    return i;
  }));
  controller.abort();
  const results = await Promise.allSettled(jobs);
  assert.equal(peak, 2);
  assert.deepEqual(results.map(item => item.status), ['fulfilled', 'fulfilled', 'rejected', 'fulfilled', 'fulfilled']);
});

test('pkg 清单必须来自对应包和提交，PR 解析后使用固定提交', async (t) => {
  const path = parseExtension(preview, 'vue-next').path;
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

test('同次手动运行的多面板共享一次刷新，后续运行可以重新解析 PR', async () => {
  const cached = createAssetCache(2);
  let calls = 0;
  const load = async () => assetEntry(++calls, true);
  assert.equal(await cached('pr', 0, load), 1);
  assert.equal(await cached('pr', 101, load), 2);
  assert.equal(await cached('pr', 101, load), 2);
  assert.equal(await cached('pr', 102, load), 3);
  assert.equal(await cached('pr', 0, load), 3);
});

test('面板预算按 UTF-8 脚本和样式累计，超限不创建 Worker，不影响其它面板', async () => {
  const limit = 24 * 1024 * 1024;
  const { signal } = new AbortController();
  let calls = 0;
  const prepare = prepareExtension({ main: '图', shim: 'x' }, 'ab', async () => {
    calls++;
    return { main: 'compiled' };
  });
  await assert.rejects(prepare(limit - 5, signal), /24 MiB/);
  assert.equal(calls, 0);
  const [full, other] = await Promise.all([prepare(limit - 6, signal), prepare(0, signal)]);
  assert.equal(full.total, limit);
  assert.equal(other.total, 6);
  assert.equal(other.modules.main, 'compiled');
  await assert.rejects(prepare(limit, signal), /24 MiB/);
  assert.equal(calls, 1);
});
