import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { COMPOSITION_API_VERSION, RUNTIMES } from '@playground/common/framework';
import { localRuntimeFiles, reactRuntimeFiles, vueRuntimeFiles } from '@playground/common/runtime';
import { fetchNpmFile, loadPreviewAssets, loadRuntime, loadRuntimeCatalog } from '@playground/core/modules/preview/services';
import { installAnimationFrames } from '@playground/iframe/modules/animation';
import { evaluateDemo } from '@playground/iframe/modules/runtime/evaluate';
import { ModuleScope } from '@playground/iframe/modules/runtime/modules';

import { createEnvironment } from '../helpers/environment';

import type { ReactRuntimeVersions } from '@playground/common/runtime';
import type { Program } from '@playground/iframe/modules/runtime/load';
import type { Factory } from '@playground/iframe/modules/runtime/modules';
import type { IframeContext } from '@playground/iframe/type';

function scriptResponse(url: string, body = 'script') {
  const spec = decodeURIComponent(new URL(url).pathname).split('/')[2];
  const version = spec.slice(spec.lastIndexOf('@') + 1).replace(/^\^/, '');
  const headers = {
    'content-type': 'application/javascript',
    'x-jsd-version': version,
  };
  return new Response(body, { headers });
}

describe('runtime', () => {
  test('同批动画帧回调按顺序执行，嵌套请求等待时间戳推进且延期后仍可取消', () => {
    const callbacks = new Map<number, FrameRequestCallback>();
    let serial = 0;
    const provider: AnimationFrameProvider = {
      cancelAnimationFrame: handle => callbacks.delete(handle),

      requestAnimationFrame(callback) {
        callbacks.set(++serial, callback);
        return serial;
      },
    };

    installAnimationFrames(provider);

    function tick(time: number) {
      for (const [handle, callback] of [...callbacks]) {
        if (callbacks.delete(handle)) callback(time);
      }
    }

    const events: string[] = [];
    let pending = 0;

    provider.requestAnimationFrame((time) => {
      events.push('first ' + time);
      provider.requestAnimationFrame(next => events.push('next ' + next));
      pending = provider.requestAnimationFrame(() => assert.fail('已取消的回调不应执行'));
    });
    provider.requestAnimationFrame(time => events.push('second ' + time));

    tick(0);
    assert.deepEqual(events, ['first 0', 'second 0']);
    tick(0);
    tick(0);
    assert.deepEqual(events, ['first 0', 'second 0']);
    provider.cancelAnimationFrame(pending);
    tick(16);
    assert.deepEqual(events, ['first 0', 'second 0', 'next 16']);
  });

  test('运行时清单按框架和版本列出 npm 产物', () => {
    const local = localRuntimeFiles('react');

    assert.deepEqual(local.map(({ file, name, packageName }) => `${name}:${packageName}/${file}`), [
      'react:react/cjs/react.production.js',
      'react/jsx-runtime:react/cjs/react-jsx-runtime.production.js',
      'scheduler:scheduler/cjs/scheduler.production.js',
      'react-dom:react-dom/cjs/react-dom.production.js',
      'react-dom/client:react-dom/cjs/react-dom-client.production.js',
    ]);
    assert.deepEqual(local.filter(item => !['scheduler', 'react-dom/client'].includes(item.name)).map(item => item.version), Array(3).fill(RUNTIMES.react.version));

    assert.deepEqual(vueRuntimeFiles('vue-next', '3.4.21'), [
      {
        file: 'dist/vue.runtime.global.prod.js',
        name: 'vue',
        packageName: 'vue',
        version: '3.4.21',
      },
    ]);
    assert.deepEqual(vueRuntimeFiles('vue', '2.7.16'), [
      {
        file: 'dist/vue.runtime.min.js',
        name: 'vue',
        packageName: 'vue',
        version: '2.7.16',
      },
    ]);
    assert.deepEqual(vueRuntimeFiles('vue', '2.6.14'), [
      {
        file: 'dist/vue.runtime.min.js',
        name: 'vue',
        packageName: 'vue',
        version: '2.6.14',
      },
      {
        file: 'dist/vue-composition-api.prod.js',
        name: '@vue/composition-api',
        packageName: '@vue/composition-api',
        version: COMPOSITION_API_VERSION,
      },
    ]);

    const names = (version: string, versions: ReactRuntimeVersions) => reactRuntimeFiles(version, versions).map(item => item.name);

    assert.deepEqual(names('16.14.0', {
      objectAssign: '^4.1.1',
      scheduler: '^0.19.1',
    }), ['react', 'react/jsx-runtime', 'scheduler', 'object-assign', 'react-dom']);
    assert.deepEqual(names('18.3.1', { scheduler: '^0.23.2' }), ['react', 'react/jsx-runtime', 'scheduler', 'react-dom']);
    assert.deepEqual(names('19.3.1', { scheduler: '^0.28.0' }), ['react', 'react/jsx-runtime', 'scheduler', 'react-dom', 'react-dom/client']);
    assert.equal(reactRuntimeFiles('18.3.1', { scheduler: '^0.23.2' })[0].file, 'cjs/react.production.min.js');
    assert.equal(reactRuntimeFiles('19.3.1', { scheduler: '^0.28.0' })[0].file, 'cjs/react.production.js');
  });

  test('非默认运行时从 CDN 加载，React 依赖版本按包清单的范围查询', async (t) => {
    const requests: string[] = [];

    t.mock.method(globalThis, 'fetch', async (url: string) => {
      requests.push(String(url));
      const path = decodeURIComponent(new URL(String(url)).pathname);

      if (path.endsWith('/react-dom@17.0.2/package.json')) {
        return Response.json({ dependencies: { scheduler: '^0.20.2' } });
      }

      if (path.endsWith('/react@17.0.2/package.json')) {
        return Response.json({ dependencies: { 'object-assign': '^4.1.1' } });
      }
      return scriptResponse(url, 'module.exports = { version: "' + path + '" };');
    });

    const scripts = await loadRuntime('react', '17.0.2', new AbortController().signal);
    assert.deepEqual(Object.keys(scripts), ['react', 'react/jsx-runtime', 'scheduler', 'object-assign', 'react-dom']);
    assert.ok(requests.includes('https://cdn.jsdelivr.net/npm/react-dom@17.0.2/package.json'));
    assert.ok(requests.includes('https://cdn.jsdelivr.net/npm/react@17.0.2/package.json'));
    assert.ok(requests.includes('https://cdn.jsdelivr.net/npm/scheduler@^0.20.2/cjs/scheduler.production.min.js'));
    assert.ok(requests.includes('https://cdn.jsdelivr.net/npm/object-assign@^4.1.1/index.js'));

    const vue = await loadRuntime('vue-next', '3.4.21', new AbortController().signal);
    assert.deepEqual(Object.keys(vue), ['vue']);
    assert.ok(vue.vue.endsWith('\nmodule.exports = Vue;'));
    assert.ok(requests.includes('https://cdn.jsdelivr.net/npm/vue@3.4.21/dist/vue.runtime.global.prod.js'));
  });

  test('版本范围请求校验 CDN 实际解析的版本', async (t) => {
    let servedVersion = '0.23.9';

    t.mock.method(globalThis, 'fetch', async () => new Response('asset', {
      headers: {
        'content-type': 'application/javascript',
        ...(servedVersion ? { 'x-jsd-version': servedVersion } : {}),
      },
    }));
    const load = (version = '^0.23.2') => fetchNpmFile('scheduler', version, 'cjs/scheduler.production.min.js');
    assert.equal(await load(), 'asset');
    for (const version of ['0.23.2', '0.23.99']) {
      servedVersion = version;
      assert.equal(await load(), 'asset');
    }

    for (const version of ['0.24.0', '0.22.0', '0.23.1', '1.0.0']) {
      servedVersion = version;
      await assert.rejects(load(), /返回了/);
    }

    servedVersion = '';
    await assert.rejects(load(), /未知版本/);

    servedVersion = '4.2.0';
    assert.equal(await load('^4.1.1'), 'asset');
    servedVersion = '4.0.9';
    await assert.rejects(load('^4.1.1'), /返回了/);
  });

  test('示例只能引用环境允许的扩展，兼容模块仅在扩展之间可见', async () => {
    const environment = createEnvironment({
      extension: name => name === 'chat' ? { title: 'Chat' } : undefined,
      framework: 'vue-next',
      packageName: 'library',
    });
    const program: Omit<Program, 'javascript'> = {
      extensions: {
        '/node/process.mjs': (_require, module) => {
          module.exports = { env: {} };
        },

        'library/es/hooks': (_require, module) => {
          module.exports = { hook: true };
        },

        'chat@1.0.0': (require, module) => {
          module.exports = {
            hook: require('library/es/hooks'),
            process: require('/node/process.mjs'),
          };
        },
      },
      framework: 'vue-next',

      library: (_require, module) => {
        module.exports = { Button: {} };
      },

      runtimes: {},
      version: '1.0.0',
    };
    const options: IframeContext = {
      environment,
      prepareLibrary: exports => ({ exports }),
    };
    const run = (javascript: Factory) => evaluateDemo({
      ...program,
      javascript,
    }, new ModuleScope({}), options);

    const allowed = run((require, module) => {
      module.exports = { default: require('chat@1.0.0') };
    });

    assert.deepEqual(allowed.Demo, {
      hook: { hook: true },
      process: { env: {} },
    });
    assert.equal(allowed.plugin, undefined);

    for (const name of ['/node/process.mjs', 'library/es/hooks']) {
      assert.throws(() => run((require) => {
        require(name);
      }), /预览暂不支持导入/);
    }
  });

  test('运行时版本列表拒绝无效的包元数据，缺少有效标签时使用最高稳定版', async (t) => {
    let metadata: unknown = null;
    t.mock.method(globalThis, 'fetch', async () => Response.json(metadata));
    const environment = createEnvironment();
    await assert.rejects(loadRuntimeCatalog(environment), { name: 'Error' });
    metadata = {
      'dist-tags': { latest: 17 },
      versions: {
        '17.0.0': {},
        '18.0.0': {},
      },
    };
    assert.equal((await loadRuntimeCatalog(environment)).latest, '18.0.0');
  });

  test('运行时列表遵循环境版本上下限和框架主版本边界', async (t) => {
    const versions = {
      vue: ['2.6.9', '2.6.10', '2.6.14', '2.7.0', '2.7.16', '3.0.0', '3.2.0', '3.4.0-beta.1', '3.5.47', '4.0.0'],
      react: ['15.6.2', '16.13.1', '16.14.0', '17.0.2', '19.3.1'],
    };

    t.mock.method(globalThis, 'fetch', async (url: string) => Response.json({
      'dist-tags': { latest: '2.7.16' },
      versions: Object.fromEntries(versions[String(url).split('/').pop() as keyof typeof versions].map(version => [version, {}])),
    }));

    assert.deepEqual((await loadRuntimeCatalog(createEnvironment({
      framework: 'vue-next',
      minRuntime: '3.2.0',
    }))).releases, ['3.5.47', '3.2.0']);
    assert.deepEqual(await loadRuntimeCatalog(createEnvironment({
      framework: 'vue',
      minRuntime: '2.6.10',
      maxRuntime: '2.7.0',
    })), {
      latest: '2.6.14',
      releases: ['2.6.14', '2.6.10'],
    });
    assert.deepEqual((await loadRuntimeCatalog(createEnvironment({
      framework: 'vue',
      minRuntime: '2.6.10',
    }))).releases, ['2.7.16', '2.7.0', '2.6.14', '2.6.10']);
    assert.deepEqual((await loadRuntimeCatalog(createEnvironment({ minRuntime: '16.14.0' }))).releases, ['19.3.1', '17.0.2', '16.14.0']);
  });

  test('不支持的运行时在加载预览资源前拒绝', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => {
      throw new Error('不应请求资源');
    });
    const environment = createEnvironment({
      framework: 'vue',
      minRuntime: '2.6.10',
      maxRuntime: '2.7.0',
    });

    for (const version of ['2.6.9', '2.7.0', '3.2.0']) {
      await assert.rejects(loadPreviewAssets(environment, '1.0.0', version, 0, 'test', new AbortController().signal), /运行时版本不在/);
    }

    assert.equal(fetch.mock.callCount(), 0);
  });
});
