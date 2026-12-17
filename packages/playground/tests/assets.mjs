import assert from 'node:assert/strict';
import test from 'node:test';

import { assetEntry, createAssetCache } from '../src/app/modules/preview/services/assetCache.ts';
import { createQueue, loadExtensionImports, prepareExtension } from '../src/app/modules/preview/services/extensionImports.ts';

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

test('扩展兼容模块只按环境授权的路径和版本加载', async () => {
  const entry = 'import "/widget@1"; import "/widget@2"; import "/node/process.mjs";';
  const calls = [];
  const load = async (path, specifier) => {
    calls.push([path, specifier]);
    return '';
  };
  await loadExtensionImports(entry, load, path => path === '/widget@1' ? 'widget@1' : undefined);
  assert.deepEqual(calls, [['/widget@1', 'widget@1'], ['/node/process.mjs', undefined]]);
});
