import './index.css';

import { MessageBridge } from '../common/bridge';
import { isRunMessage, isThemeMessage, MAX_ERROR_LENGTH } from '../common/protocol';
import { applyTheme } from '../common/theme';
import { installAnimationFrames } from './modules/animation';
import { observeCanvas } from './modules/canvas';
import { InteractionSession } from './modules/interaction';
import { installPrivateFields } from './modules/privacy';
import { mountDemo } from './modules/runtime';
import { VisualSession } from './modules/visual';

import type { Environment } from '../common/config';
import type { RunMessage } from '../common/protocol';
import type { IframeAdapter } from './type';

export type { IframeAdapter, IframeContext } from './type';

const SOURCE_MAP_DIRECTIVE = /\n?\/[/*][#@]\s*sourceMappingURL=\S+\s*(?:\*\/)?\s*$/;
const SOURCE_MAP_FIELDS = ['css', 'icons', 'javascript', 'library', 'libraryCss'] as const satisfies readonly (keyof RunMessage)[];

function stripSourceMap(source: string) {
  return source.replace(SOURCE_MAP_DIRECTIVE, '');
}

// 禁止示例将预览区域用作链接跳转入口，保留组件内的点击处理
function preventLink(event: MouseEvent) {
  if (event.composedPath().some(node => node instanceof Element && node.matches('a[href], area[href]'))) {
    event.preventDefault();
  }
}

/**
 * 在预览沙盒中绑定项目适配器并接收工作区的运行指令
 */
export function mountIframe(environments: Environment[], adapter: IframeAdapter) {
  const container = document.getElementById('root');
  const canvas = document.getElementById('preview-canvas');
  if (!container || !canvas) throw new Error('Preview root element is missing.');

  addEventListener('click', preventLink, true);
  addEventListener('auxclick', preventLink, true);

  const run = async (event: MessageEvent<unknown>) => {
    if (window.parent === window || window.origin !== 'null') return;

    if (event.origin !== location.origin || event.source !== window.parent || !isRunMessage(event.data)) {
      return;
    }

    const port = event.ports[0];
    if (!port) return;

    const bridge = new MessageBridge(port);

    bridge.subscribe((message) => {
      if (message === 'ping') bridge.send('pong');
    });
    // 每个预览文档只执行一次运行指令
    removeEventListener('message', run);

    const message = event.data;

    // 避免产物末尾的 sourceMappingURL 会相对预览文档发起请求，并被内容安全策略拦截
    for (const field of SOURCE_MAP_FIELDS) {
      const source = message[field];
      if (source) message[field] = stripSourceMap(source);
    }

    for (const name of Object.keys(message.runtimes)) {
      message.runtimes[name] = stripSourceMap(message.runtimes[name]);
    }

    const reportedWarnings = new Set<string>();
    let dispose = () => bridge.close();
    let stopObservingCanvas: (() => void) | undefined;
    let failed = false;

    function reportError(error: unknown) {
      if (failed) return;

      failed = true;
      let data: string;

      try {
        data = String(error).slice(0, MAX_ERROR_LENGTH);
      } catch {
        // 示例可抛出无法转换为字符串的值
        data = '预览运行失败。';
      }

      bridge.send({
        data,
        type: 'error',
      });
      dispose();
    }

    addEventListener('error', (event) => {
      if (failed || event.filename?.startsWith('chrome-extension://')) return;

      // 脚本可能抛出空值，保留带有源码位置的异常
      if (event.error != null || event.lineno || event.colno || !event.message) {
        reportError(event.error ?? event.message);
        return;
      }

      // 仅有消息时无法确定脚本执行失败，同一预览按消息去重
      const data = event.message.slice(0, MAX_ERROR_LENGTH);
      if (reportedWarnings.has(data)) return;

      reportedWarnings.add(data);
      console.warn(event.message);
      bridge.send({
        data,
        type: 'warning',
      });
    });

    addEventListener('unhandledrejection', ({ reason }) => {
      // 仅上报预览自身的异常，排除浏览器扩展注入脚本产生的拒绝事件
      const rejection: unknown = reason;
      const stack = rejection && typeof rejection === 'object' && 'stack' in rejection ? rejection.stack : undefined;
      const firstFrame = typeof stack === 'string' ? stack.match(/^[ \t]+at .+$/m)?.[0] : undefined;
      if (firstFrame && /(?:\s|\()chrome-extension:\/\//.test(firstFrame)) return;

      reportError(reason);
    });

    try {
      const environment = environments.find(env => env.framework === message.framework);
      if (!environment) throw new Error('当前项目不支持该运行环境。');
      applyTheme(message.themeMode);
      const stylesheet = document.createElement('style');
      stylesheet.textContent = message.libraryCss;
      document.head.prepend(stylesheet);
      if (message.css) {
        const demoStyles = document.createElement('style');
        demoStyles.textContent = message.css;
        document.head.append(demoStyles);
      }

      installAnimationFrames(window);
      const releaseFields = installPrivateFields(adapter.controls);
      const interaction = new InteractionSession(container, canvas, bridge, adapter.controls);
      const visuals = new VisualSession(container, canvas, bridge);

      dispose = () => {
        stopObservingCanvas?.();
        releaseFields();
        interaction.dispose();
        visuals.dispose();
        bridge.close();
      };

      const unmount = await mountDemo(container, message, {
        context: {
          environment,
          prepareLibrary: adapter.prepareLibrary,
        },
        onError: reportError,

        onReady() {
          if (failed) return;

          stopObservingCanvas ??= observeCanvas(canvas, container);
          bridge.send({ type: 'ready' });
        },
      });

      addEventListener('pagehide', () => {
        if (!failed) dispose();
        unmount();
      }, { once: true });
    } catch (error) {
      reportError(error);
    }
  };

  addEventListener('message', run);
  addEventListener('message', (event: MessageEvent<unknown>) => {
    if (event.origin === location.origin && event.source === window.parent && isThemeMessage(event.data)) {
      applyTheme(event.data.themeMode);
    }
  });
}
