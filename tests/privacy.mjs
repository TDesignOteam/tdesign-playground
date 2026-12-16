import assert from 'node:assert/strict';
import test from 'node:test';

import { sampleFor } from '../src/iframe/modules/privacy.ts';

test('按类型、自动填充提示和中英文名称选择固定模拟值', () => {
  for (const type of ['password', 'email', 'tel', 'file']) {
    assert.ok(sampleFor(type, ''));
  }
  for (const hint of ['current-password', 'one-time-code', 'cc-number', 'apiKey', 'access_token', '验证码', '手机号', '邮箱', '密钥', '信用卡']) {
    assert.ok(sampleFor('text', hint), hint);
  }
});

test('普通字段、数字和代码输入不启用模拟', () => {
  for (const hint of ['姓名', '请输入', 'postalCode', '数量', 'source code', 'address', 'number']) {
    assert.equal(sampleFor('text', hint), undefined, hint);
  }
});
