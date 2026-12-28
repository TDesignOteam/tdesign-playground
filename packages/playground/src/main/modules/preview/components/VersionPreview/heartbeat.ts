import { PREVIEW_RESPONSE_TIMEOUT } from '../../../../../common/protocol';

import type { MessageBridge } from '../../../../../common/bridge';

/**
 * 仅在前台轮询已挂载的预览，最多保留一个待响应请求。
 * 多个面板可能共用渲染线程，超时后允许自行恢复，由用户决定是否停止。
 */
export function monitorPreview(bridge: MessageBridge, onStall: (stalled: boolean) => void) {
  let timer: ReturnType<typeof setTimeout>;
  let state: 'idle' | 'pending' | 'stalled' = 'idle';

  function ping() {
    state = 'pending';
    bridge.send('ping');
    timer = setTimeout(() => {
      state = 'stalled';
      onStall(true);
    }, PREVIEW_RESPONSE_TIMEOUT);
  }

  function schedule() {
    clearTimeout(timer);
    if (state === 'stalled') onStall(false);

    state = 'idle';
    if (!document.hidden) timer = setTimeout(ping, 1000);
  }

  const unsubscribe = bridge.subscribe((message) => {
    if (state !== 'idle' && message === 'pong') schedule();
  });

  document.addEventListener('visibilitychange', schedule);
  schedule();

  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', schedule);
    unsubscribe();
  };
}
