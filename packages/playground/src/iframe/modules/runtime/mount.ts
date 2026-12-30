import classNames from 'classnames';

import { isVue27 } from '@playground/common/framework';

import { evaluateDemo } from './evaluate';
import { loadProgram } from './load';
import { ModuleScope } from './modules';

import type { RunMessage } from '@playground/common/protocol';
import type { IframeContext } from '@playground/iframe/type';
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
  version: string;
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

type ReactElement = unknown;
type ReactContainer = HTMLElement | DocumentFragment;

interface ReactRoot {
  render: (element: ReactElement) => void;
  unmount: () => void;
}

interface ReactWrapperProps {
  children?: ReactElement;
  onReady?: () => void;
}

interface ReactComponent {
  props: ReactWrapperProps;
  state: { failed: boolean };
  setState: (state: unknown) => void;
}

interface ReactRuntime {
  Component: new (props: ReactWrapperProps) => ReactComponent;
  createElement: (type: unknown, props?: object | null, ...children: unknown[]) => ReactElement;
}

interface ReactDomRuntime {
  createRoot?: (container: ReactContainer) => ReactRoot;
  render?: (element: ReactElement, container: ReactContainer) => unknown;
  unmountComponentAtNode?: (container: ReactContainer) => boolean;
}

/**
 * 为第三方库提供独立的 React 挂载接口，保留示例可见的运行时导出
 */
function createLibraryRequire(modules: ModuleScope, client: ReactDomRuntime) {
  const reactDom = modules.get('react-dom') as ReactDomRuntime;
  const { createRoot } = client;
  if (reactDom.render) return modules.require;
  if (!createRoot) throw new Error('React 运行时未提供 createRoot');

  const roots = new WeakMap<ReactContainer, ReactRoot>();
  const pendingUnmounts = new WeakSet<ReactRoot>();

  function unmount(container: ReactContainer) {
    const root = roots.get(container);
    if (!root) return false;
    if (pendingUnmounts.has(root)) return true;

    pendingUnmounts.add(root);
    // 同步卸载会刷新当前事件中其他根节点的待处理更新
    queueMicrotask(() => {
      if (!pendingUnmounts.delete(root)) return;

      roots.delete(container);
      root.unmount();
    });
    return true;
  }

  const renderer = {
    ...reactDom,

    render(element: ReactElement, container: ReactContainer) {
      let root = roots.get(container);

      if (!root) {
        if (element === null) return;

        root = createRoot(container);
        roots.set(container, root);
      }

      pendingUnmounts.delete(root);
      root.render(element);
    },

    unmountComponentAtNode: unmount,
  };
  return (name: string) => name === 'react-dom' ? renderer : modules.require(name);
}

function createReactTree(React: ReactRuntime, Demo: unknown, { onError, onReady }: Pick<PreviewCallbacks, 'onError' | 'onReady'>) {
  class Boundary extends React.Component {
    state = { failed: false };

    static getDerivedStateFromError() {
      return { failed: true };
    }

    componentDidCatch(error: unknown) {
      onError(error);
    }

    render() {
      return this.state.failed
        ? React.createElement('p', { className: 'playground-runtime-error' }, '预览发生运行错误')
        : this.props.children;
    }
  }

  class Mounted extends React.Component {
    componentDidMount() {
      this.props.onReady?.();
    }

    render() {
      return React.createElement(Demo);
    }
  }
  return React.createElement(Boundary, null, React.createElement(Mounted, { onReady }));
}

function mountReact(container: HTMLElement, message: Program, modules: ModuleScope, callbacks: PreviewCallbacks) {
  const { context, onError, onReady } = callbacks;
  const React = modules.get('react') as ReactRuntime;
  const reactDom = modules.get('react-dom') as ReactDomRuntime;

  // React 18 的 createRoot 由 react-dom 导出，React 19 使用独立入口文件
  if (reactDom.createRoot && !modules.has('react-dom/client')) {
    modules.set('react-dom/client', reactDom);
  }

  const client = (modules.has('react-dom/client') ? modules.get('react-dom/client') : reactDom) as ReactDomRuntime;

  const { Demo } = evaluateDemo(message, modules, context, createLibraryRequire(modules, client));
  if (!Demo) throw new Error('请从 Demo.tsx 默认导出一个 React 组件。');

  const tree = createReactTree(React, Demo, {
    onError,
    onReady,
  });
  const root = client.createRoot?.(container);

  if (root) {
    root.render(tree);
    return () => root.unmount();
  }

  const { render, unmountComponentAtNode } = reactDom;
  if (!render || !unmountComponentAtNode) throw new Error('React 运行时缺少挂载或卸载接口');

  render(tree, container);
  return () => {
    unmountComponentAtNode(container);
  };
}

function mountVue2(container: HTMLElement, message: Program, modules: ModuleScope, { context, onError, onReady }: PreviewCallbacks) {
  const runtime = modules.get('vue') as Vue2Runtime;
  modules.set('classnames', classNames);
  runtime.config.errorHandler = onError;
  if (!isVue27(runtime.version)) {
    const compositionApi = modules.get('@vue/composition-api') as { default: unknown };
    runtime.use(compositionApi.default);
  }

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

function mountVue3(container: HTMLElement, message: Program, modules: ModuleScope, { context, onError, onReady }: PreviewCallbacks) {
  const runtime = modules.get('vue') as Vue3Runtime;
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
  const modules = new ModuleScope(message.runtimes);

  switch (message.framework) {
    case 'react': {
      return mountReact(container, message, modules, callbacks);
    }

    case 'vue': {
      return mountVue2(container, message, modules, callbacks);
    }

    case 'vue-next': {
      return mountVue3(container, message, modules, callbacks);
    }
  }
}
