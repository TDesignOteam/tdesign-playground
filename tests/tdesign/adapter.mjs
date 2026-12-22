import assert from 'node:assert/strict';
import test from 'node:test';

import { prepareLibrary } from '../../apps/tdesign/src/adapter.ts';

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
