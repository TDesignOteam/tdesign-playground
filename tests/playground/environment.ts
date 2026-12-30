import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { parseExtension, resolveExtensions } from '@playground/common/extensions';
import { loadThemePreference, saveThemePreference } from '@playground/common/theme';
import { parsePkg, versionLink } from '@playground/core/modules/preview/utils/versions';

import { createEnvironment } from '../helpers/environment';

describe('environment', () => {
  test('同一框架按环境匹配包和仓库，仓库名可以不同于包名', () => {
    const env = createEnvironment({
      framework: 'react',
      packageName: 'library',
      repository: 'org/repo',
    });
    const url = 'https://pkg.pr.new/org/repo/library@123';
    assert.equal(versionLink(url, env)!.href, 'https://github.com/org/repo/pull/123');
    assert.equal(parsePkg(url, {
      ...env,
      repository: 'org/other',
    }), undefined);
    assert.equal(parsePkg(url, {
      ...env,
      packageName: 'other',
    }), undefined);
  });

  test('扩展权限随环境隔离，未配置图标时不对首项做特殊处理', () => {
    const env = createEnvironment({ extension: name => name === 'extra'
      ? {
          title: 'Extra',
          repo: 'org/repo',
        }
      : undefined });

    assert.equal(resolveExtensions([], ['extra'], env).missing, 'extra');
    assert.equal(resolveExtensions(['extra@1.0.0'], ['extra'], env).missing, undefined);
    assert.equal(parseExtension('extra@1.0.0', createEnvironment({ extension: () => undefined })), undefined);
    assert.equal(parseExtension('https://pkg.pr.new/org/other/extra@123', env), undefined);
  });

  test('主题偏好使用调用方的存储前缀', () => {
    const storage = new Map();
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

    try {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
          getItem: (key: string) => storage.get(key),
          setItem: (key: string, value: string) => storage.set(key, value),
        },
      });
      saveThemePreference('dark', 'first');
      assert.equal(storage.get('first-theme'), 'dark');
      assert.equal(loadThemePreference('second'), 'light');
    } finally {
      if (original) {
        Object.defineProperty(globalThis, 'localStorage', original);
      } else {
        Reflect.deleteProperty(globalThis, 'localStorage');
      }
    }
  });

  test('省略扩展策略时默认拒绝额外包', () => {
    assert.equal(parseExtension('extra@1.0.0', createEnvironment()), undefined);
    assert.equal(parseExtension('https://pkg.pr.new/org/repo/extra@123', createEnvironment()), undefined);
    assert.deepEqual(resolveExtensions(['extra@1.0.0'], ['extra'], createEnvironment()).selected, []);
  });
});
