import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { isPreviewEvent, MAX_ERROR_LENGTH } from '@playground/common/protocol';
import { fetchNpmFile, getFileText, loadPreviewIcons } from '@playground/main/modules/preview/services';

import { createEnvironment } from '../helpers/environment';

describe('security', () => {
  test('预览依赖只接受匹配的脚本或样式，不携带凭据且拒绝重定向', async (t) => {
    let mime = 'application/javascript; charset=utf-8';
    let version = '2.6.14';

    t.mock.method(globalThis, 'fetch', (_: string, options: RequestInit) => {
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      return Promise.resolve(new Response('asset', { headers: {
        'content-type': mime,
        'x-jsd-version': version,
      } }));
    });
    const load = (file: string) => fetchNpmFile('vue', '2.6.14', file);
    assert.equal(await load('vue.min.js'), 'asset');
    mime = 'text/html';
    await assert.rejects(load('vue.min.js'), /文件类型/);
    mime = 'text/css';
    await assert.rejects(load('vue.min.js'), /文件类型/);
    assert.equal(await load('demo.css'), 'asset');
    version = '2.6.15';
    await assert.rejects(load('demo.css'), /返回了/);
  });

  test('按实际响应体限制资源，拒绝类型不匹配的预览包及超大元数据', async () => {
    const response = (body: string, type: string) => new Response(body, { headers: {
      'content-type': type,
      'content-length': '1',
    } });

    await assert.rejects(getFileText(response('asset', 'text/html'), 'library.js'), /文件类型/);
    await assert.rejects(getFileText(response('asset', 'application/javascript'), 'library.css'), /文件类型/);
    await assert.rejects(getFileText(response('x'.repeat(256 * 1024 + 1), 'application/json'), 'package.json'), /大小超出/);
    assert.equal(await getFileText(response('{}', 'application/vnd.npm.install-v1+json'), 'catalog.json'), '{}');
  });

  test('预览通道只接收挂载状态及长度受限的错误和警告消息', () => {
    assert.ok(isPreviewEvent({ type: 'ready' }));
    for (const type of ['error', 'warning']) {
      assert.ok(isPreviewEvent({
        type,
        data: 'x'.repeat(MAX_ERROR_LENGTH),
      }));
      for (const data of [null, {}, 'x'.repeat(MAX_ERROR_LENGTH + 1)]) {
        assert.equal(isPreviewEvent({
          type,
          data,
        }), false);
      }
    }

    assert.equal(isPreviewEvent({ type: 'run' }), false);
  });

  test('图标脚本按版本复用，超过六个版本后释放最早的缓存', async (t) => {
    const icons = {
      name: 'tdesign-icons-react',
      file: 'dist/index.min.js',
    };
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('asset', { headers: { 'content-type': 'application/javascript' } }));
    const load = (version: string) => loadPreviewIcons(createEnvironment({ icons }), [icons.name], version);
    await Promise.all([load('1.0.0'), load('1.0.0')]);
    assert.equal(fetch.mock.callCount(), 1);
    for (let i = 1; i <= 6; i++) {
      await load('1.0.' + i);
    }

    await load('1.0.0');
    assert.equal(fetch.mock.callCount(), 8);
  });
});
