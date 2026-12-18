import { parseExtension } from '@common/extensions';

import type { PreviewContext } from '../../adapter';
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

export function evaluateDemo({ framework, library, icons, extensions, javascript, version }: Program, modules: Map<string, unknown>, { environment, prepareLibrary }: PreviewContext) {
  const target = prepareLibrary(evaluateModule(library, modules), framework, version);
  modules.set(environment.packageName, target.exports);
  if (icons !== undefined && environment.icons) modules.set(environment.icons.name, evaluateModule(icons, modules));

  if (extensions) {
    const dependencies = new Map(modules);

    for (const [name, script] of Object.entries(extensions)) {
      const exports = evaluateModule(script, dependencies);
      dependencies.set(name, exports);
      if (parseExtension(name, environment)) modules.set(name, exports);
    }
  }

  const { default: Demo } = evaluateModule(javascript, modules) as { default?: unknown };
  return { Demo, plugin: target.plugin };
}
