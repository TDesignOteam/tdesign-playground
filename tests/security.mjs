import assert from 'node:assert/strict';
import test from 'node:test';

import { fetchNpmFile } from '../src/app/modules/preview/services/npm.ts';

test('预览依赖只接受匹配的脚本或样式，不携带凭据且拒绝重定向', async (t) => {
  let mime = 'application/javascript; charset=utf-8';
  let version = '2.6.14';
  t.mock.method(globalThis, 'fetch', (_, options) => {
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    return Promise.resolve(new Response('asset', { headers: { 'content-type': mime, 'x-jsd-version': version } }));
  });
  const load = file => fetchNpmFile('vue', '2.6.14', file);
  assert.equal(await load('vue.min.js'), 'asset');
  mime = 'text/html';
  await assert.rejects(load('vue.min.js'), /文件类型/);
  mime = 'text/css';
  await assert.rejects(load('vue.min.js'), /文件类型/);
  assert.equal(await load('demo.css'), 'asset');
  version = '2.6.15';
  await assert.rejects(load('demo.css'), /返回了/);
});
