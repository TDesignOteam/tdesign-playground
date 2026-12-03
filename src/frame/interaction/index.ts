import { isSyncCommand } from '../../common/protocol';
import { captureInteractions } from './capture';
import { createFocusMirror } from './focus';
import { applyAction } from './replay';

import type { MessageBridge } from '../../common/bridge';

export function connectInteractions(root: HTMLElement, bridge: MessageBridge) {
  let enabled = false;
  let primary = false;
  let current: AbortController | undefined;
  const mirrorFocus = createFocusMirror();
  const capture = captureInteractions(root, bridge.send, mirrorFocus);
  const unsubscribe = bridge.subscribe((message) => {
    if (!isSyncCommand(message)) return;
    if (message.type === 'sync') {
      enabled = message.enabled;
      primary = message.primary;
      current?.abort();
      current = undefined;
      capture.configure(enabled && primary);
      return;
    }
    if (!enabled || primary) return;
    current?.abort();
    const controller = new AbortController();
    current = controller;
    applyAction(root, message.action, mirrorFocus, controller.signal).then(() => {
      if (!controller.signal.aborted) bridge.send({ type: 'result', id: message.id });
    }, (error: unknown) => {
      if (controller.signal.aborted) return;
      const detail = error instanceof Error ? error.message : String(error);
      bridge.send({ type: 'result', id: message.id, error: detail.slice(0, 500) });
    });
  });
  return {
    ready: () => bridge.send({ type: 'ready' }),
    dispose() {
      unsubscribe();
      current?.abort();
      capture.dispose();
    },
  };
}
