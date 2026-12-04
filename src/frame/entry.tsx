import './index.css';

import { createRoot } from 'react-dom/client';

import { createBridge } from '../common/bridge';
import { isRunMessage, isThemeMessage } from '../common/protocol';
import { applyTheme } from '../common/theme';
import { DemoRenderer } from './components';
import { connectInteractions } from './interaction';
import { evaluateDemo } from './runtime';
import { createSessionStorage } from './runtime';
import { connectVisuals } from './visual';

import type { PreviewEvent, PreviewMessage } from '../common/protocol';

const container = document.getElementById('root');
if (!container) throw new Error('Preview root element is missing.');
const root = createRoot(container);

function send(event: PreviewEvent) {
  const message: PreviewMessage = { channel: 'tdesign-preview', ...event };
  window.parent.postMessage(message, '*');
}

window.addEventListener('error', (event) => {
  if (event.filename?.startsWith('chrome-extension://')) return;
  send({ type: 'error', data: String(event.error ?? event.message) });
});

window.addEventListener('unhandledrejection', ({ reason }) => {
  // 仅上报预览自身的异常，排除浏览器扩展注入脚本产生的拒绝事件
  const rejection: unknown = reason;
  const stack = rejection && typeof rejection === 'object' && 'stack' in rejection ? rejection.stack : undefined;
  const firstFrame = typeof stack === 'string' ? stack.match(/^[ \t]+at .+$/m)?.[0] : undefined;
  if (firstFrame && /(?:\s|\()chrome-extension:\/\//.test(firstFrame)) return;
  send({ type: 'error', data: String(reason) });
});

const run = (event: MessageEvent<unknown>) => {
  if (window.parent === window || window.origin !== 'null') return;
  if (event.source !== window.parent || !isRunMessage(event.data)) return;
  window.removeEventListener('message', run);
  const message = event.data;
  let dispose = () => {};
  try {
    applyTheme(message.themeMode);
    Object.defineProperty(window, 'sessionStorage', { configurable: true, value: createSessionStorage() });
    const stylesheet = document.createElement('style');
    stylesheet.textContent = message.css;
    document.head.prepend(stylesheet);
    const port = event.ports[0];
    const bridge = port ? createBridge(port) : undefined;
    const interaction = bridge ? connectInteractions(container, bridge) : undefined;
    const disposeVisuals = bridge ? connectVisuals(container, bridge) : undefined;
    dispose = () => {
      interaction?.dispose();
      disposeVisuals?.();
      bridge?.close();
    };
    const Demo = evaluateDemo(message);
    root.render(
      <DemoRenderer
        Demo={Demo}
        onError={(error) => {
          dispose();
          send({ type: 'error', data: error });
        }}
        onReady={() => {
          send({ type: 'mounted' });
          interaction?.ready();
        }}
      />,
    );
    window.addEventListener('pagehide', dispose, { once: true });
  } catch (error) {
    dispose();
    send({ type: 'error', data: String(error) });
  }
};

window.addEventListener('message', run);
window.addEventListener('message', (event: MessageEvent<unknown>) => {
  if (event.source === window.parent && isThemeMessage(event.data)) applyTheme(event.data.themeMode);
});
