import { parseExtension } from '@common/extensions';
import { iconsPackage, libraryPackage } from '@common/framework';

import type { Program } from './load';

export function evaluateModule(runModule: Program['library'], modules: ReadonlyMap<string, unknown>): unknown {
  const module: { exports: unknown } = { exports: {} };

  function requireModule(name: string) {
    if (!modules.has(name)) throw new Error(`预览暂不支持导入 “${name}”。`);
    return modules.get(name);
  }

  runModule(requireModule, module, module.exports);
  return module.exports;
}

export function evaluateDemo({ framework, library, icons, extensions, javascript, version }: Program, modules: Map<string, unknown>) {
  const libraryName = libraryPackage(framework);
  const tdesign = evaluateModule(library, modules) as Record<string, unknown>;
  if (!tdesign.Button) throw new Error('CDN 文件未导出 TDesign 组件。');

  // Vue 组件库的默认导入依赖产物的模块标识
  modules.set(libraryName, framework === 'react' ? { ...tdesign, version } : Object.assign(tdesign, { version }));
  if (icons !== undefined) modules.set(iconsPackage(framework), evaluateModule(icons, modules));

  if (extensions) {
    const dependencies = new Map(modules);

    for (const [name, script] of Object.entries(extensions)) {
      const exports = evaluateModule(script, dependencies);
      dependencies.set(name, exports);
      if (parseExtension(name, framework)) modules.set(name, exports);
    }
  }

  const { default: Demo } = evaluateModule(javascript, modules) as { default?: unknown };
  return { Demo, plugin: tdesign.default };
}
