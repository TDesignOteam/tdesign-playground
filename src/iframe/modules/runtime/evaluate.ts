import { iconsPackage, libraryPackage } from '../../../common/framework';

import type { RunMessage } from '../../../common/protocol';

export function evaluateModule(script: string, modules: ReadonlyMap<string, unknown>): unknown {
  const module: { exports: unknown } = { exports: {} };

  function requireModule(name: string) {
    if (!modules.has(name)) throw new Error(`预览暂不支持导入 “${name}”。`);
    return modules.get(name);
  }

  // 组件库和示例代码仅在当前预览 iframe 内执行
  const runModule = new Function('require', 'module', 'exports', script);
  runModule(requireModule, module, module.exports);
  return module.exports;
}

export function evaluateDemo({ framework, library, icons, javascript, version }: RunMessage, modules: Map<string, unknown>) {
  const libraryName = libraryPackage(framework);
  const tdesign = evaluateModule(library, modules) as Record<string, unknown>;
  if (!tdesign.Button) throw new Error('CDN 文件未导出 TDesign 组件。');

  // Vue 组件库的默认导入依赖产物的模块标识
  modules.set(libraryName, framework === 'react' ? { ...tdesign, version } : Object.assign(tdesign, { version }));
  if (icons !== undefined) modules.set(iconsPackage(framework), evaluateModule(icons, modules));

  const { default: Demo } = evaluateModule(javascript, modules) as { default?: unknown };
  return { Demo, plugin: tdesign.default };
}
