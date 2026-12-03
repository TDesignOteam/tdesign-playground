import React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as reactDom from 'react-dom';

import type { ComponentType } from 'react';
import type { RunMessage } from '../../common/protocol';

type TDesignModule = Record<string, unknown>;

const modules = new Map<string, unknown>([
  ['react', React],
  ['react/jsx-runtime', jsxRuntime],
  ['react-dom', reactDom],
]);

function requireModule(name: string) {
  if (!modules.has(name)) {
    throw new Error(`预览暂不支持导入 “${name}”。`);
  }
  return modules.get(name);
}

function evaluate(script: string): unknown {
  const module: { exports: unknown } = { exports: {} };
  // 组件库和示例代码仅在当前预览 iframe 内执行
  const runModule = new Function('require', 'module', 'exports', script);
  runModule(requireModule, module, module.exports);
  return module.exports;
}

export function evaluateDemo({ library, icons, javascript, version }: RunMessage) {
  const tdesign = evaluate(library) as TDesignModule;
  if (!tdesign.Button) throw new Error('CDN 文件未导出 TDesign 组件。');
  // 预览导入的版本号统一采用已加载包的元数据
  modules.set('tdesign-react', { ...tdesign, version });
  if (icons !== undefined) modules.set('tdesign-icons-react', evaluate(icons));
  const { default: Demo } = evaluate(javascript) as { default?: ComponentType };
  if (!Demo) throw new Error('请从 Demo.tsx 默认导出一个 React 组件。');
  return Demo;
}
