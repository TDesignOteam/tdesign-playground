import assert from 'node:assert/strict';
import test from 'node:test';

import { hasWorkspaceChanges, resolveEnvironment } from '../src/app/navigation.ts';

const vue = { framework: 'vue-next', version: '1.0.0' };
const react = { framework: 'react', version: '2.0.0' };
const environments = [vue, react];

test('框架优先使用链接、已选偏好、项目顺序，旧分享固定按 React 解析', () => {
  assert.equal(resolveEnvironment(environments, null, false, null), vue);
  assert.equal(resolveEnvironment(environments, null, false, 'react'), react);
  assert.equal(resolveEnvironment(environments, 'vue-next', false, 'react'), vue);
  assert.equal(resolveEnvironment(environments, null, true, 'vue-next'), react);
  assert.equal(resolveEnvironment(environments, 'vue-next', true, 'react'), vue);
  assert.equal(resolveEnvironment([vue], null, true, null), undefined);
  assert.equal(resolveEnvironment([vue], 'unknown', true, null), undefined);
  assert.equal(resolveEnvironment([vue], null, false, 'react'), vue);
});

test('按默认示例判断重置风险，运行过的修改、版本、依赖和对比设置均需确认', () => {
  const panels = [1, 2].map(id => ({ id, version: vue.version }));
  const state = { panels, source: 'demo', primaryId: 1, syncEnabled: true, visualDiff: true };
  const changed = patch => hasWorkspaceChanges({ ...state, ...patch }, vue, 'demo');
  assert.equal(changed({}), false);
  assert.equal(changed({ review: { number: 1 } }), true);
  assert.equal(changed({ source: 'edited' }), true);
  assert.equal(changed({ panels: panels.slice(1) }), true);
  assert.equal(changed({ panels: [panels[0], { id: 2, version: '0.9.0' }] }), true);
  assert.equal(changed({ panels: [panels[0], { ...panels[1], extensions: ['extra@1.0.0'] }] }), true);
  assert.equal(changed({ primaryId: 2 }), true);
  assert.equal(changed({ syncEnabled: false }), true);
  assert.equal(changed({ visualDiff: false }), true);
});
