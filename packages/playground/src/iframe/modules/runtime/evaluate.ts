import { parseExtension } from '../../../common/extensions';

import type { IframeContext } from '../../type';
import type { Program } from './load';

// 一个同步任务内的嵌套循环共用预算，交还控制权后重新计时。
function createLoopGuard() {
  const now = performance.now.bind(performance);
  let deadline = 0;
  let iterations = 0;

  return () => {
    if (!deadline) {
      deadline = now() + 2000;
      queueMicrotask(() => {
        deadline = 0;
      });
    } else if (++iterations % 512 === 0 && now() > deadline) {
      throw new Error('示例循环执行超时，请检查循环条件或拆分长任务后重新运行。');
    }
  };
}

export function evaluateModule(runModule: Program['library'], modules: ReadonlyMap<string, unknown>, checkLoop?: () => void): unknown {
  const module: { exports: unknown; checkLoop?: () => void } = { exports: {} };
  if (checkLoop) module.checkLoop = checkLoop;

  function requireModule(name: string) {
    if (!modules.has(name)) throw new Error(`预览暂不支持导入 “${name}”。`);
    return modules.get(name);
  }

  runModule(requireModule, module, module.exports);
  return module.exports;
}

export function evaluateDemo({ extensions, framework, version, icons, javascript, library }: Program, modules: Map<string, unknown>, { environment, prepareLibrary }: IframeContext) {
  const target = prepareLibrary(evaluateModule(library, modules), framework, version);
  modules.set(environment.packageName, target.exports);
  if (icons !== undefined && environment.icons) {
    modules.set(environment.icons.name, evaluateModule(icons, modules));
  }

  if (extensions) {
    const dependencies = new Map(modules);

    for (const [name, script] of Object.entries(extensions)) {
      const exports = evaluateModule(script, dependencies);
      dependencies.set(name, exports);
      if (parseExtension(name, environment)) modules.set(name, exports);
    }
  }

  const { default: Demo } = evaluateModule(javascript, modules, createLoopGuard()) as { default?: unknown };
  return { Demo, plugin: target.plugin };
}
