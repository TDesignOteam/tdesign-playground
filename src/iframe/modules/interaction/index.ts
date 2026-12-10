import { isSyncCommand } from '../../../common/protocol';
import { InteractionCapture } from './capture';
import { FocusMirror } from './focus';
import { InteractionReplay } from './replay';
import { InteractionTargets } from './targets';

import type { MessageBridge } from '../../../common/bridge';

type Role = 'disabled' | 'follower' | 'primary';

export class InteractionSession {
  private readonly capture: InteractionCapture;
  private readonly replay: InteractionReplay;
  private readonly unsubscribe: () => void;
  private current: AbortController | undefined;
  private role: Role = 'disabled';

  constructor(root: HTMLElement, private readonly bridge: MessageBridge) {
    const targets = new InteractionTargets(root);
    const focus = new FocusMirror();
    this.replay = new InteractionReplay(targets, focus);
    this.capture = new InteractionCapture(targets, event => bridge.send(event), focus);
    this.unsubscribe = bridge.subscribe(this.receive);
  }

  dispose() {
    this.unsubscribe();
    this.resetReplay();
    this.capture.dispose();
  }

  ready() {
    this.bridge.send({ type: 'ready' });
  }

  private readonly receive = (message: unknown) => {
    if (!isSyncCommand(message)) return;

    if (message.type === 'sync') {
      if (!message.enabled) {
        this.role = 'disabled';
      } else {
        this.role = message.primary ? 'primary' : 'follower';
      }

      this.resetReplay();
      this.capture.configure(this.role === 'primary');
      return;
    }

    if (this.role !== 'follower') return;

    this.current?.abort();
    const controller = new AbortController();
    this.current = controller;
    this.replay.apply(message.action, controller.signal).then(() => {
      if (!controller.signal.aborted) this.bridge.send({ type: 'result', id: message.id });
    }, (error: unknown) => {
      if (controller.signal.aborted) return;

      const detail = error instanceof Error ? error.message : String(error);
      this.bridge.send({ type: 'result', id: message.id, error: detail.slice(0, 500) });
    });
  };

  private resetReplay() {
    this.current?.abort();
    this.current = undefined;
    this.replay.reset();
  }
}
