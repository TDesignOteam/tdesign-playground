import { parseExtension } from '@playground/common/extensions';

import type { IframeContext } from '@playground/iframe/type';
import type { Program } from './load';
import type { Factory, ModuleScope } from './modules';

type ModuleRequire = (name: string) => unknown;

/**
 * 在同步任务内共享循环预算，交还控制权后重新计时
 */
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

function evaluateModule(runModule: Factory, require: ModuleRequire, checkLoop?: () => void): unknown {
  const module: {
    exports: unknown;
    checkLoop?: () => void;
  } = { exports: {} };
  if (checkLoop) module.checkLoop = checkLoop;

  runModule(require, module, module.exports);
  return module.exports;
}

export function evaluateDemo({ extensions, framework, version, icons, javascript, library }: Program, modules: ModuleScope, { environment, prepareLibrary }: IframeContext, requireLibrary: ModuleRequire = modules.require) {
  const target = prepareLibrary(evaluateModule(library, requireLibrary), framework, version);
  modules.set(environment.packageName, target.exports);
  if (icons !== undefined && environment.icons) {
    modules.set(environment.icons.name, evaluateModule(icons, requireLibrary));
  }

  if (extensions) {
    // 仅环境允许的扩展可被示例引用，兼容模块只在扩展之间可见
    const dependencies = new Map<string, unknown>();
    const require: ModuleRequire = name => dependencies.has(name) ? dependencies.get(name) : requireLibrary(name);

    for (const [name, script] of Object.entries(extensions)) {
      const exports = evaluateModule(script, require);
      dependencies.set(name, exports);
      if (parseExtension(name, environment)) modules.set(name, exports);
    }
  }

  const { default: Demo } = evaluateModule(javascript, modules.require, createLoopGuard()) as { default?: unknown };

  return {
    Demo,
    plugin: target.plugin,
  };
}
