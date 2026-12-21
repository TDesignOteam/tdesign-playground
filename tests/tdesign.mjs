import assert from 'node:assert/strict';
import test from 'node:test';

import { prepareLibrary } from '../apps/tdesign/src/adapter.ts';
import { project } from '../apps/tdesign/src/config.ts';
import { fetchPkgAssets } from '../packages/playground/src/app/modules/preview/services/esm.ts';
import { parsePkg, versionLink } from '../packages/playground/src/app/modules/preview/utils/versions.ts';

test('三个框架保留正式版链接、测试包简写与所属仓库校验', () => {
  assert.deepEqual(project.environments.map(env => env.framework), ['vue-next', 'vue', 'react']);
  for (const environment of project.environments) {
    const { framework, version } = environment;
    const name = 'tdesign-' + framework;
    const repo = 'Tencent/' + name;
    assert.equal(versionLink(version, environment).href, 'https://www.npmjs.com/package/' + name + '/v/' + version);
    for (const prefix of ['', 'Tencent/', repo + '/']) {
      const url = 'https://pkg.pr.new/' + prefix + name + '@123';
      assert.equal(versionLink(url, environment).href, 'https://github.com/' + repo + '/pull/123');
    }
    const headSha = 'a'.repeat(40);
    const link = versionLink(`https://pkg.pr.new/${name}@${headSha}`, environment, { headSha, number: 42 });
    assert.equal(link.label, 'PR #42 · aaaaaaa');
    assert.equal(link.href, 'https://github.com/' + repo + '/commit/' + headSha);
    for (const prefix of ['other/', 'Tencent/other/', 'other/' + name + '/']) {
      assert.equal(parsePkg('https://pkg.pr.new/' + prefix + name + '@123', environment), undefined);
    }
  }
});

test('PR 解析后从同一提交读取项目脚本和样式', async (t) => {
  const pkg = parsePkg('https://pkg.pr.new/tdesign-vue-next@123', project.environments[0]);
  const base = 'https://esm.sh/pr/Tencent/tdesign-vue-next/tdesign-vue-next@';
  const urls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    urls.push(url);
    const response = url.includes('package.json')
      ? Response.json({ name: pkg.name, version: '1.2.3' })
      : new Response('asset', { headers: { 'content-type': url.includes('.css') ? 'text/css' : 'application/javascript' } });
    return Object.defineProperty(response, 'url', { value: url.replace('@123/', '@abcdef0/') });
  });
  const assets = await fetchPkgAssets(pkg, false);
  assert.equal(assets.pkgCommit, 'abcdef0');
  assert.deepEqual(urls, ['123/package.json', 'abcdef0/dist/tdesign.min.js', 'abcdef0/dist/tdesign.min.css'].map(file => base + file + '?raw'));
});

test('React 不修改原始导出，Vue 保留模块标识与插件，缺失组件时拒绝挂载', () => {
  const react = Object.freeze({ Button: {} });
  assert.equal(prepareLibrary(react, 'react', '1.2.3').exports.version, '1.2.3');
  for (const framework of ['vue', 'vue-next']) {
    const library = { Button: {}, default: {} };
    const result = prepareLibrary(library, framework, '1.2.3');
    assert.equal(result.exports, library);
    assert.equal(result.plugin, library.default);
  }
  assert.throws(() => prepareLibrary({}, 'react', '1.2.3'), /未导出 TDesign 组件/);
});

test('环境绑定只为 Vue 3 Chat 声明附加样式与主库模块', () => {
  for (const env of project.environments) {
    const chat = env.extension('@tdesign-' + env.framework + '/chat');
    assert.equal(Boolean(chat), env.framework !== 'vue');
    assert.equal(Boolean(chat?.style && chat.libraryImport), env.framework === 'vue-next');
    assert.equal(env.extension('@tdesign/shared', 'Tencent/tdesign-react').verifyRepository, true);
    assert.equal(env.extension('@tdesign/shared', 'other/tdesign-react'), undefined);
    assert.equal(env.bundleImport('/omi@^7.2.0?target=es2022'), 'omi@7.2.0');
    assert.equal(env.bundleImport('/omi@^8.2.0?target=es2022'), undefined);
  }
});
