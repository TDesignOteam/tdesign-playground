import React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as reactDom from 'react-dom';
import { createRoot } from 'react-dom/client';
import classNames from 'classnames';

import { DemoRenderer } from './components/DemoRenderer';
import { evaluateDemo, evaluateModule } from './evaluate';
import { loadProgram } from './load';

import type { ComponentType } from 'react';
import type { RunMessage } from '../../../common/protocol';
import type { IframeContext } from '../../type';
import type { Program } from './load';

interface PreviewCallbacks {
  context: IframeContext;
  onError: (error: unknown) => void;
  onReady: () => void;
}

interface VueConfig {
  errorHandler: PreviewCallbacks['onError'];
}

interface Vue2Instance {
  $destroy: () => void;
  $mount: (target: HTMLElement) => void;
}

interface Vue2Runtime {
  new (options: { render: (createElement: (component: unknown) => unknown) => unknown }): Vue2Instance;
  config: VueConfig;
  nextTick: (callback: () => void) => void;
  use: (plugin: unknown) => void;
}

interface Vue3App {
  config: VueConfig;
  mount: (target: HTMLElement) => void;
  unmount: () => void;
  use: (plugin: unknown) => void;
}

interface Vue3Runtime {
  Suspense: unknown;
  createApp: (component: unknown) => Vue3App;
  h: (type: unknown, props?: object, slots?: object) => unknown;
  nextTick: (callback: () => void) => Promise<void>;
}

function mountReact(container: HTMLElement, message: Program, { context, onError, onReady }: PreviewCallbacks) {
  const modules = new Map<string, unknown>([
    ['react', React],
    ['react/jsx-runtime', jsxRuntime],
    ['react-dom', reactDom],
    ['react-dom/client', { createRoot }],
  ]);
  const { Demo } = evaluateDemo(message, modules, context);
  if (!Demo) throw new Error('请从 Demo.tsx 默认导出一个 React 组件。');
  const root = createRoot(container);
  root.render(<DemoRenderer Demo={Demo as ComponentType} onError={onError} onReady={onReady} />);
  return () => root.unmount();
}

function mountVue2(container: HTMLElement, message: Program, { context, onError, onReady }: PreviewCallbacks) {
  if (!message.runtime || !message.compositionApi) throw new Error('Vue 2 运行时未加载。');
  const modules = new Map<string, unknown>([['classnames', classNames]]);
  const runtime = evaluateModule(message.runtime, modules) as Vue2Runtime;
  runtime.config.errorHandler = onError;
  modules.set('vue', runtime);

  const compositionApi = evaluateModule(message.compositionApi, modules) as { default: unknown };
  runtime.use(compositionApi.default);
  modules.set('@vue/composition-api', compositionApi);

  const { Demo, plugin } = evaluateDemo(message, modules, context);
  if (!Demo) throw new Error('请从 Demo.vue 默认导出一个 Vue 组件。');
  if (plugin) runtime.use(plugin);

  // Vue 2 会替换挂载节点，保留外层容器以维持交互同步和视觉采样
  const target = document.createElement('div');
  container.append(target);
  const app = new runtime({ render: createElement => createElement(Demo) });
  app.$mount(target);
  runtime.nextTick(onReady);
  return () => app.$destroy();
}

function mountVue3(container: HTMLElement, message: Program, { context, onError, onReady }: PreviewCallbacks) {
  if (!message.runtime) throw new Error('Vue 3 运行时未加载。');
  const runtime = evaluateModule(message.runtime, new Map()) as Vue3Runtime;
  const modules = new Map<string, unknown>([['vue', runtime]]);
  const { Demo, plugin } = evaluateDemo(message, modules, context);
  if (!Demo) throw new Error('请从 Demo.vue 默认导出一个 Vue 组件。');

  // 异步 setup 完成且视图更新后再通知工作区，避免对比或录制空白画面
  const { Suspense, h } = runtime;
  const app = runtime.createApp({
    render: () => h(Suspense, { onResolve: () => runtime.nextTick(onReady) }, { default: () => h(Demo) }),
  });

  app.config.errorHandler = onError;
  if (plugin) app.use(plugin);
  app.mount(container);
  return () => app.unmount();
}

export async function mountDemo(container: HTMLElement, data: RunMessage, callbacks: PreviewCallbacks) {
  const message = await loadProgram(data);

  switch (message.framework) {
    case 'react':
      return mountReact(container, message, callbacks);
    case 'vue':
      return mountVue2(container, message, callbacks);
    case 'vue-next':
      return mountVue3(container, message, callbacks);
  }
}
