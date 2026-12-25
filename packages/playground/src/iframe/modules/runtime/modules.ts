export type Factory = (require: (name: string) => unknown, module: { exports: unknown }, exports: unknown) => void;

/**
 * 按 CommonJS 语义按需求值沙盒模块，重复导入复用已缓存的导出
 */
export class ModuleScope {
  private readonly factories = new Map<string, Factory>();
  private readonly values = new Map<string, unknown>();

  constructor(factories: Record<string, Factory>) {
    for (const [name, factory] of Object.entries(factories)) {
      this.factories.set(name, factory);
    }
  }

  get(name: string): unknown {
    if (this.values.has(name)) return this.values.get(name);

    const factory = this.factories.get(name);
    if (!factory) throw new Error(`预览暂不支持导入 “${name}”。`);

    const module: { exports: unknown } = { exports: {} };
    // 先登记导出对象，循环导入可以取到后续写入的成员
    this.values.set(name, module.exports);
    try {
      factory(this.require, module, module.exports);
    } catch (error) {
      this.values.delete(name);
      throw error;
    }

    this.values.set(name, module.exports);
    return module.exports;
  }

  has(name: string) {
    return this.values.has(name) || this.factories.has(name);
  }

  require = (name: string) => this.get(name);

  set(name: string, value: unknown) {
    this.values.set(name, value);
  }
}
