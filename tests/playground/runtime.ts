import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { COMPOSITION_API_VERSION, localRuntimeFiles, reactRuntimeFiles, RUNTIMES, vueRuntimeFiles } from '@playground/common';
import { evaluateDemo } from '@playground/iframe/modules/runtime/evaluate';
import { ModuleScope } from '@playground/iframe/modules/runtime/modules';
import { fetchNpmFile, loadRuntime, loadRuntimeCatalog } from '@playground/main/modules/preview/services';

import { createEnvironment } from '../helpers/environment';

import type { ReactRuntimeVersions } from '@playground/common';
import type { Program } from '@playground/iframe/modules/runtime/load';
import type { Factory } from '@playground/iframe/modules/runtime/modules';
import type { IframeContext } from '@playground/iframe/type';

function scriptResponse(url: string, body = 'script') {
  const spec = decodeURIComponent(new URL(url).pathname).split('/')[2];
  const version = spec.slice(spec.lastIndexOf('@') + 1).replace(/^\^/, '');
  const headers = { 'content-type': 'application/javascript', 'x-jsd-version': version };
  return new Response(body, { headers });
}

describe('runtime', () => {
  test('运行时清单按框架和版本列出 npm 产物', () => {
    const local = localRuntimeFiles('react');

    assert.deepEqual(local.map(({ file, name, packageName }) => `${name}:${packageName}/${file}`), [
      'react:react/cjs/react.production.min.js',
      'react/jsx-runtime:react/cjs/react-jsx-runtime.production.min.js',
      'scheduler:scheduler/cjs/scheduler.production.min.js',
      'react-dom:react-dom/cjs/react-dom.production.min.js',
    ]);
    assert.deepEqual(local.filter(item => item.name !== 'scheduler').map(item => item.version), Array(3).fill(RUNTIMES.react.version));

    assert.deepEqual(vueRuntimeFiles('vue-next', '3.4.21'), [
      { file: 'dist/vue.runtime.global.prod.js', name: 'vue', packageName: 'vue', version: '3.4.21' },
    ]);
    assert.deepEqual(vueRuntimeFiles('vue', '2.7.16'), [
      { file: 'dist/vue.runtime.min.js', name: 'vue', packageName: 'vue', version: '2.7.16' },
      { file: 'dist/vue-composition-api.prod.js', name: '@vue/composition-api', packageName: '@vue/composition-api', version: COMPOSITION_API_VERSION },
    ]);

    const names = (version: string, versions: ReactRuntimeVersions) => reactRuntimeFiles(version, versions).map(item => item.name);
    assert.deepEqual(names('16.14.0', { objectAssign: '^4.1.1', scheduler: '^0.19.1' }), ['react', 'react/jsx-runtime', 'scheduler', 'object-assign', 'react-dom']);
    assert.deepEqual(names('18.3.1', { scheduler: '^0.23.2' }), ['react', 'react/jsx-runtime', 'scheduler', 'react-dom']);
    assert.deepEqual(names('19.3.1', { scheduler: '^0.28.0' }), ['react', 'react/jsx-runtime', 'scheduler', 'react-dom', 'react-dom/client']);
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
      headers: { 'content-type': 'application/javascript', ...(servedVersion ? { 'x-jsd-version': servedVersion } : {}) },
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
          module.exports = { hook: require('library/es/hooks'), process: require('/node/process.mjs') };
        },
      },
      framework: 'vue-next',

      library: (_require, module) => {
        module.exports = { Button: {} };
      },

      runtimes: {},
      version: '1.0.0',
    };
    const options: IframeContext = { environment, prepareLibrary: exports => ({ exports }) };
    const run = (javascript: Factory) => evaluateDemo({ ...program, javascript }, new ModuleScope({}), options);

    const allowed = run((require, module) => {
      module.exports = { default: require('chat@1.0.0') };
    });

    assert.deepEqual(allowed.Demo, { hook: { hook: true }, process: { env: {} } });
    assert.equal(allowed.plugin, undefined);

    for (const name of ['/node/process.mjs', 'library/es/hooks']) {
      assert.throws(() => run((require) => {
        require(name);
      }), /预览暂不支持导入/);
    }
  });

  test('运行时版本列表只保留下限以上的稳定版，Vue 按主版本区分', async (t) => {
    const versions = {
      vue: ['2.6.10', '2.7.16', '3.0.0', '3.2.0', '3.4.0-beta.1', '3.5.47', '4.0.0'],
      react: ['15.6.2', '16.13.1', '16.14.0', '17.0.2', '19.3.1'],
    };

    t.mock.method(globalThis, 'fetch', async (url: string) => Response.json({
      versions: Object.fromEntries(versions[String(url).split('/').pop() as keyof typeof versions].map(version => [version, {}])),
    }));

    assert.deepEqual((await loadRuntimeCatalog('vue-next', '3.2.0')).releases, ['3.5.47', '3.2.0']);
    assert.deepEqual((await loadRuntimeCatalog('vue', '2.6.10')).releases, ['2.7.16', '2.6.10']);
    assert.deepEqual((await loadRuntimeCatalog('react', '16.14.0')).releases, ['19.3.1', '17.0.2', '16.14.0']);
  });
});
