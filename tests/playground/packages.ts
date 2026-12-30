import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { fetchPkgAssets, resolvePreviewPackage } from '@playground/main/modules/preview/services/esm';
import { matchesBundle, matchesRepository } from '@playground/main/modules/preview/services/extensions';
import { parsePkg } from '@playground/main/modules/preview/utils/versions';

import { createEnvironment } from '../helpers/environment';

describe('packages', () => {
  test('测试包区分六位 PR 编号与纯数字短提交，统一提交标识大小写', () => {
    const environment = createEnvironment();

    const { packageName, repository } = environment;
    const [owner] = repository.split('/');

    for (const prefix of ['', `${owner}/`, `${repository}/`]) {
      const url = `https://pkg.pr.new/${prefix}${packageName}@`;
      assert.equal(parsePkg(url + '123456', environment)?.isPr, true);
      for (const sha of ['1234567', 'ABCDEF0', 'a'.repeat(40)]) {
        const parsed = parsePkg(url + sha, environment);
        assert.equal(parsed?.isPr, false);
        assert.equal(parsed.ref, sha.toLowerCase());
      }

      for (const ref of ['abcdef', 'a'.repeat(41), '123456g']) {
        assert.equal(parsePkg(url + ref, environment), undefined);
      }
    }
  });

  test('包仓库、版本、提交及 Hooks 子路径必须与请求匹配', () => {
    const repo = 'org/library';
    const metadata = {
      name: '@example/extra',
      repository: { url: 'git+https://github.com/' + repo + '.git' },
    };

    assert.ok(matchesRepository(metadata, '@example/extra', repo));
    assert.ok(!matchesRepository(metadata, '@example/extra', 'org/other'));
    assert.ok(!matchesRepository(metadata, '@example/other', repo));
    const path = 'pr/' + repo + '/@example/extra@9ead37f';
    assert.ok(matchesBundle(path, '/' + path + '/es2022/extra.bundle.mjs'));
    assert.ok(!matchesBundle(path, '/' + path + '1/es2022/extra.bundle.mjs'));
    assert.ok(!matchesBundle('pkg@1.0.0', '/pkg@1.0.1/es2022/pkg.bundle.mjs'));
    assert.ok(!matchesBundle('pkg@1.0.0/es/hooks', '/pkg@1.0.0/es2022/pkg.bundle.mjs'));
  });

  test('版本范围和 latest 经 esm.sh 解析后必须返回同名包的三段数字版本', () => {
    for (const ref of ['^1.0.0', '~1.0.0', 'latest']) {
      const path = 'pkg@' + ref;
      assert.ok(matchesBundle(path, '/pkg@1.0.1/es2022/pkg.bundle.mjs'));
      assert.ok(!matchesBundle(path, '/pkg@latest/es2022/pkg.bundle.mjs'));
      assert.ok(!matchesBundle(path, '/pkg@1.0/es2022/pkg.bundle.mjs'));
      assert.ok(!matchesBundle(path, '/pkg@1.0.1-beta/es2022/pkg.bundle.mjs'));
      assert.ok(!matchesBundle(path, '/other@1.0.1/es2022/pkg.bundle.mjs'));
    }
  });

  test('pkg 清单必须来自对应包和提交，PR 解析后使用固定提交', async (t) => {
    const path = 'pr/org/library/@example/extra@7179';
    const pinned = path.replace('7179', '9ead37f');
    let name = '@example/extra';

    t.mock.method(globalThis, 'fetch', async () => {
      const response = Response.json({
        name,
        version: '0.7.0',
      });
      return Object.defineProperty(response, 'url', { value: 'https://esm.sh/' + pinned + '/package.json?raw' });
    });
    const resolve = (source: string) => resolvePreviewPackage(source, '@example/extra', false);

    assert.deepEqual(await resolve(path), {
      commit: '9ead37f',
      version: '0.7.0',
    });
    await assert.rejects(resolve(path.replace('7179', 'abcdef0')), /提交地址/);
    name = '@example/other';
    await assert.rejects(resolve(path), /有效测试包/);
  });

  test('预览包清单请求失败或返回异常时停止加载，重试可解析有效提交', async (t) => {
    const { packageName, repository } = createEnvironment();
    const path = `pr/${repository}/${packageName}@`;
    const resolve = () => resolvePreviewPackage(path + '12', packageName, false);
    const commit = 'abcdef0';
    const version = '1.0.0';
    let response = new Response(null, { status: 404 });

    t.mock.method(globalThis, 'fetch', async () => Object.defineProperty(response, 'url', {
      value: `https://esm.sh/${path}${commit}/package.json?raw`,
    }));

    await assert.rejects(resolve(), /404/);
    response = new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } });
    await assert.rejects(resolve(), /文件类型/);
    response = new Response('{', { headers: { 'Content-Type': 'application/json' } });
    await assert.rejects(resolve(), SyntaxError);
    response = Response.json({ name: packageName });
    await assert.rejects(resolve(), /有效测试包/);
    response = Response.json({
      name: packageName,
      version,
    });
    assert.deepEqual(await resolve(), {
      commit,
      version,
    });
  });

  test('PR 解析后从同一提交读取项目脚本和样式', async (t) => {
    const environment = createEnvironment({
      packageName: 'library',
      repository: 'org/library',
      entry: {
        script: 'dist/library.js',
        style: 'dist/library.css',
      },
    });
    const pkg = parsePkg('https://pkg.pr.new/org/library/library@123', environment);
    assert.ok(pkg);
    const base = 'https://esm.sh/pr/org/library/library@';
    const urls: string[] = [];

    t.mock.method(globalThis, 'fetch', async (url: string) => {
      urls.push(url);
      const response = url.includes('package.json')
        ? Response.json({
            name: pkg.name,
            version: '1.2.3',
          })
        : new Response('asset', { headers: { 'content-type': url.includes('.css') ? 'text/css' : 'application/javascript' } });
      return Object.defineProperty(response, 'url', { value: url.replace('@123/', '@abcdef0/') });
    });
    const assets = await fetchPkgAssets(pkg, false);
    assert.equal(assets.pkgCommit, 'abcdef0');
    assert.deepEqual(urls, ['123/package.json', 'abcdef0/dist/library.js', 'abcdef0/dist/library.css'].map(file => base + file + '?raw'));
  });
});
