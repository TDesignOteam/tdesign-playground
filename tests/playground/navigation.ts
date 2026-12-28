import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { hasWorkspaceChanges, resolveEnvironment } from '@playground/main/navigation';

import { createEnvironment } from '../helpers/environment';

const vue = createEnvironment({
  framework: 'vue-next',
  version: '1.0.0',
});
const react = createEnvironment({
  framework: 'react',
  version: '2.0.0',
});
const environments = [vue, react];

describe('navigation', () => {
  test('框架优先使用链接、已选偏好、项目顺序，不支持的框架不能回退', () => {
    assert.equal(resolveEnvironment(environments, null, null), vue);
    assert.equal(resolveEnvironment(environments, null, 'react'), react);
    assert.equal(resolveEnvironment(environments, 'vue-next', 'react'), vue);
    assert.equal(resolveEnvironment([vue], 'unknown', null), undefined);
    assert.equal(resolveEnvironment([vue], null, 'react'), vue);
  });

  test('按默认示例判断重置风险，运行过的修改、版本、依赖和对比设置均需确认', () => {
    const panels = [1, 2].map(id => ({
      id,
      version: vue.version,
    }));
    const state = {
      panels,
      source: 'demo',
      primaryId: 1,
      syncEnabled: true,
      visualDiff: true,
    };
    const changed = (patch: Record<string, unknown>) => hasWorkspaceChanges({
      ...state,
      ...patch,
    }, vue, 'demo');

    assert.equal(changed({}), false);
    assert.equal(hasWorkspaceChanges(undefined, vue, 'demo'), true);
    assert.equal(changed({ recording: { steps: [] } }), true);
    assert.equal(changed({ review: { number: 1 } }), true);
    assert.equal(changed({ source: 'edited' }), true);
    assert.equal(changed({ panels: panels.slice(1) }), true);
    assert.equal(changed({ panels: [panels[0], {
      id: 2,
      version: '0.9.0',
    }] }), true);
    assert.equal(changed({ panels: [panels[0], {
      ...panels[1],
      extensions: ['extra@1.0.0'],
    }] }), true);
    assert.equal(changed({ panels: [panels[0], {
      ...panels[1],
      runtimeVersion: '3.4.21',
    }] }), true);
    assert.equal(changed({ primaryId: 2 }), true);
    assert.equal(changed({ syncEnabled: false }), true);
    assert.equal(changed({ visualDiff: false }), true);
  });
});
