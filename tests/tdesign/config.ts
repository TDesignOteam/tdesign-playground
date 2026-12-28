import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { project } from '@apps/tdesign';
import { loadCatalog } from '@playground/main/modules/preview/services/catalog';
import { loadExtensionImports } from '@playground/main/modules/preview/services/extensions';
import { isLibraryRelease, isRuntimePair, isSupportedRuntime, pairedRuntime, pairedVersion, parsePkg, versionLink } from '@playground/main/modules/preview/utils';
import { createWorkspaceStore } from '@playground/main/store/workspace';

describe('config', () => {
  test('三个框架保留正式版链接、测试包简写与所属仓库校验', () => {
    assert.deepEqual(project.environments.map(env => env.framework), ['vue-next', 'vue', 'react']);
    for (const environment of project.environments) {
      const { framework, version } = environment;
      const name = 'tdesign-' + framework;
      const repo = 'Tencent/' + name;

      assert.deepEqual(versionLink(version, environment), {
        href: 'https://www.npmjs.com/package/' + name + '/v/' + version,
        label: name + ' ' + version,
      });
      for (const prefix of ['', 'Tencent/', repo + '/']) {
        const url = 'https://pkg.pr.new/' + prefix + name + '@123';
        assert.equal(versionLink(url, environment)!.href, 'https://github.com/' + repo + '/pull/123');
      }

      const headSha = 'a'.repeat(40);
      const link = versionLink(`https://pkg.pr.new/${name}@${headSha}`, environment, {
        headSha,
        number: 42,
        base: 'main',
        baseSha: 'b'.repeat(40),
        repo,
        title: '',
      });

      assert.equal(link!.label, 'PR #42 · aaaaaaa');
      assert.equal(link!.href, 'https://github.com/' + repo + '/commit/' + headSha);
      for (const prefix of ['other/', 'Tencent/other/', 'other/' + name + '/']) {
        assert.equal(parsePkg('https://pkg.pr.new/' + prefix + name + '@123', environment), undefined);
      }
    }
  });

  test('Vue 环境覆盖普通版和 naruto 的运行时依赖范围', () => {
    const environment = project.environments.find(env => env.framework === 'vue');
    assert.ok(environment);

    for (const version of ['2.6.10', '2.6.14', '2.7.14', '2.7.16']) {
      assert.ok(isSupportedRuntime(version, environment));
    }

    for (const version of ['2.6.9', '2.7.0', '2.7.13', '3.2.0']) {
      assert.ok(!isSupportedRuntime(version, environment));
    }
  });

  test('发布分支按运行时配对，优先保留主库版本号', async (t) => {
    const environment = project.environments.find(env => env.framework === 'vue')!;
    const versions = ['1.0.0', '1.1.0', '1.0.0-naruto', '1.2.0-naruto', '1.2.0-alpha.1'];

    t.mock.method(globalThis, 'fetch', async () => Response.json({
      'dist-tags': { latest: '1.1.0' },
      versions: Object.fromEntries(versions.map(version => [version, {}])),
    }));
    const catalog = await loadCatalog(environment);
    assert.deepEqual(new Set(catalog.releases), new Set(versions.slice(0, -1)));
    assert.equal(catalog.latest, '1.1.0');
    assert.equal(isLibraryRelease('1.2.0-alpha.1', environment), false);
    assert.equal(pairedVersion('1.0.0', '2.7.16', catalog.releases, environment), '1.0.0-naruto');
    assert.equal(pairedVersion('1.1.0', '2.7.16', catalog.releases, environment), '1.2.0-naruto');
    assert.equal(pairedVersion('1.2.0-naruto', '2.6.14', catalog.releases, environment), '1.1.0');
    assert.equal(pairedRuntime('1.0.0-naruto', undefined, environment), '2.7.16');
    assert.equal(pairedRuntime('1.0.0', '2.7.16', environment), undefined);
    assert.equal(isRuntimePair('1.0.0-naruto', '2.6.14', environment), false);
    assert.equal(isRuntimePair('1.0.0', '2.7.16', environment), false);

    const store = createWorkspaceStore({
      environment,
      themeMode: 'light',
    });

    store.getState().updateVersion(1, { version: '1.0.0-naruto' });
    assert.equal(store.getState().panels[0].runtimeVersion, '2.7.16');
    store.getState().updateVersion(1, { version: '1.0.0' });
    assert.equal(store.getState().panels[0].runtimeVersion, undefined);
    store.getState().updateVersion(1, {
      version: 'latest',
      runtimeVersion: '2.7.16',
    });
    store.getState().setCatalog({ catalog });
    assert.equal(store.getState().panels[0].version, '1.2.0-naruto');
    assert.equal(store.getState().panels[0].runtimeVersion, '2.7.16');
  });

  test('环境绑定只为 Vue 3 Chat 声明附加样式与主库模块', () => {
    for (const env of project.environments) {
      const chat = env.extension!('@tdesign-' + env.framework + '/chat');
      assert.equal(Boolean(chat), env.framework !== 'vue');
      assert.equal(Boolean(chat?.style && chat.libraryImport), env.framework === 'vue-next');
      assert.equal(env.extension!('@tdesign/shared', 'Tencent/tdesign-react')!.verifyRepository, true);
      assert.equal(env.extension!('@tdesign/shared', 'other/tdesign-react'), undefined);
    }
  });

  test('扩展静态依赖仅接受指定构建目标的 npm 包根路径与版本', () => {
    for (const env of project.environments) {
      assert.ok(env.bundleImport);
      for (const specifier of ['omi@^7.2.0', 'omi@^8.2.0', 'store@^10.0.0', '@scope/utils@~1.2.0', 'store@1.2.3']) {
        assert.equal(env.bundleImport('/' + specifier + '?target=es2022'), specifier);
      }

      for (const path of ['//host/pkg@1.0.0', '/../pkg@1.0.0', '/pkg@latest', '/pkg@1.0.0/sub', '/pkg@1.0.0?raw']) {
        assert.equal(env.bundleImport(path + '?target=es2022'), undefined);
      }
    }
  });

  test('扩展按版本范围请求静态依赖并以原始导入路径注册模块', async () => {
    const path = '/store@^1.0.0?target=es2022';
    const entry = `import '${path}'; import('/optional@1.0.0?target=es2022')`;
    const modules = await loadExtensionImports(entry, async (name, specifier) => {
      assert.equal(name, path);
      assert.equal(specifier, 'store@^1.0.0');
      return 'export const value = 1';
    }, project.environments[0].bundleImport);

    assert.deepEqual(modules, { [path]: 'export const value = 1' });
  });
});
