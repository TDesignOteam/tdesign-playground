import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { assetEntry, createAssetCache, loadPkg, loadPreviewIcons } from '@playground/main/modules/preview/services';
import { createQueue, loadExtensionImports, prepareExtension } from '@playground/main/modules/preview/services/extensions';
import { parsePkg } from '@playground/main/modules/preview/utils/versions';

import { createEnvironment } from '../helpers/environment';

describe('assets', () => {
  test('并发刷新等待旧请求并复用新结果，失败后可重试', async () => {
    const cached = createAssetCache(2);
    const load = async () => assetEntry('new', true);
    const old = cached('chat', 0, async () => assetEntry('old', true));
    const refresh = cached('chat', 1, load);
    const duplicate = cached('chat', 1, async () => assert.fail());
    assert.deepEqual(await Promise.all([old, refresh, duplicate]), ['old', 'new', 'new']);
    assert.equal(await cached('chat', 1, async () => assert.fail()), 'new');
    assert.equal(await cached('chat', 2, async () => assetEntry('updated', true)), 'updated');
    assert.equal(await cached('chat', 0, async () => assert.fail()), 'updated');
    let pending!: AbortSignal;

    await assert.rejects(cached('hooks', 0, async (signal) => {
      pending = signal;
      throw new Error('offline');
    }), /offline/);
    assert.ok(pending.aborted);
    assert.equal(await cached('hooks', 0, load), 'new');
  });

  test('重跑 PR 时，最后一个面板离开后停止旧脚本和样式下载，新请求使用最新提交', async (t) => {
    const environment = createEnvironment({
      packageName: 'library',
      repository: 'org/library',
      entry: {
        script: 'demo.js',
        style: 'demo.css',
      },
    });
    const pkg = parsePkg('https://pkg.pr.new/org/library/library@123', environment);
    assert.ok(pkg);
    const started = Promise.withResolvers<void>();
    const signals: AbortSignal[] = [];
    let commit = 'abcdef0';

    t.mock.method(globalThis, 'fetch', async (url: string, { signal }: { signal: AbortSignal }) => {
      if (url.includes('package.json')) {
        const response = Response.json({
          name: pkg.name,
          version: '1.0.0',
        });
        return Object.defineProperty(response, 'url', { value: url.replace('@123/', '@' + commit + '/') });
      }

      if (url.includes('@abcdef0/')) {
        signals.push(signal);
        if (signals.length === 2) started.resolve();
        return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
      }
      return new Response('updated', { headers: { 'content-type': url.includes('.css') ? 'text/css' : 'application/javascript' } });
    });

    const run = (id: number, controller: AbortController) => loadPkg(pkg, id, 'test', controller.signal);
    const a = new AbortController();
    const b = new AbortController();
    const first = [a, b].map(controller => assert.rejects(run(1, controller), { name: 'AbortError' }));
    await started.promise;
    a.abort();
    assert.ok(signals.every(signal => !signal.aborted));
    b.abort();
    assert.ok(signals.every(signal => signal.aborted));
    commit = '123abcd';
    const refreshed = await run(2, new AbortController());
    await Promise.all(first);
    assert.equal(refreshed.pkgCommit, commit);
    assert.equal(refreshed.library, 'updated');
  });

  test('重新运行刷新默认图标，固定版本的图标继续复用', async (t) => {
    const icons = {
      name: 'tdesign-icons-react',
      file: 'dist/index.min.js',
    };
    const load = (id: number, version?: string) => loadPreviewIcons(createEnvironment({ icons }), [icons.name], version, id, new AbortController().signal);
    let latest = '1.0.0';
    const requests = t.mock.method(globalThis, 'fetch', async (url: string) => {
      if (url.endsWith('/latest')) {
        return Response.json({
          name: icons.name,
          version: latest,
        });
      }
      return new Response('icons', { headers: { 'content-type': 'application/javascript' } });
    });

    assert.equal((await load(1))!.version, '1.0.0');
    latest = '1.0.1';
    assert.equal((await load(2))!.version, latest);
    await load(2, '1.0.0');
    const count = requests.mock.callCount();
    assert.equal((await load(3, '1.0.0'))!.version, '1.0.0');
    assert.equal(requests.mock.callCount(), count);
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
    let shared!: AbortSignal;
    const load = (signal: AbortSignal) => new Promise<never>((_, reject) => {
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

  test('面板预算按 UTF-8 脚本和样式累计，超限不创建 Worker，不影响其它面板', async () => {
    const limit = 24 * 1024 * 1024;
    const { signal } = new AbortController();
    let calls = 0;
    const prepare = prepareExtension({
      main: '图',
      shim: 'x',
    }, 'ab', async () => {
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
    const calls: [string, string | undefined][] = [];
    const load = async (path: string, specifier?: string) => {
      calls.push([path, specifier]);
      return '';
    };

    await loadExtensionImports(entry, load, path => path === '/widget@1' ? 'widget@1' : undefined);
    assert.deepEqual(calls, [['/widget@1', 'widget@1'], ['/node/process.mjs', undefined]]);
  });

  test('多个面板共享请求，PR 与 latest 五分钟后重取，固定提交和正式版缓存七天', async (t) => {
    let now = 0;
    t.mock.method(Date, 'now', () => now);
    const cached = createAssetCache(4);
    const sources: [string, boolean][] = [['pr', true], ['latest', true], ['commit', false], ['release', false]];
    let loads = 0;
    const read = ([source, mutable]: [string, boolean]) => cached(source, 0, async () => assetEntry(++loads, mutable));
    await Promise.all([...sources, ...sources].map(read));
    assert.equal(loads, 4);
    now = 300_000;
    assert.deepEqual(await Promise.all(sources.map(read)), [5, 6, 3, 4]);
    now = 7 * 86_400_000;
    await Promise.all(sources.map(read));
    assert.equal(loads, 10);
  });
});
