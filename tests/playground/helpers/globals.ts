import type { TestContext } from 'node:test';

/**
 * 为当前测试临时提供浏览器全局对象，结束后恢复原属性描述符
 */
export function mockGlobals(t: TestContext, values: Record<string, unknown>) {
  for (const [name, value] of Object.entries(values)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);

    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value,
    });
    t.after(() => {
      if (original) {
        Object.defineProperty(globalThis, name, original);
      } else {
        Reflect.deleteProperty(globalThis, name);
      }
    });
  }
}
