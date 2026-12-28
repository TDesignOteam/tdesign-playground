import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { installPrivateFields, isSensitive, privateValues, sampleFor } from '@playground/iframe/modules/privacy';

describe('privacy', () => {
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

  test('沙盒使用项目表单标签保护敏感值，卸载后不沿用上次的标签识别', (t) => {
    class Input {
      type = 'text';
      value = 'private@example.invalid';
      closest(selector: string) {
        return selector.startsWith('input') ? this : null;
      }

      getAttribute() {
        return null;
      }
    }

    const field = new Input() as Input & HTMLInputElement;
    const mocks = {
      HTMLInputElement: Input,
      document: {
        body: {},
        querySelectorAll: () => [field],
      },
      window: new EventTarget(),
      MutationObserver: class { observe() {} disconnect() {} },
    };

    for (const [key, value] of Object.entries(mocks)) {
      const previous = Object.getOwnPropertyDescriptor(globalThis, key);

      Object.defineProperty(globalThis, key, {
        value,
        configurable: true,
      });
      t.after(() => {
        if (previous) {
          Object.defineProperty(globalThis, key, previous);
        } else {
          Reflect.deleteProperty(globalThis, key);
        }
      });
    }

    const dispose = installPrivateFields({ formLabel: () => '邮箱' });
    assert.ok(field.readOnly);
    assert.ok(isSensitive(field));
    assert.ok(privateValues()(field.value));
    dispose();
    assert.equal(isSensitive(field), false);
  });
});
