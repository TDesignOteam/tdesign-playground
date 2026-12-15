import { isSyncCommand } from '@common/protocol';

import { InteractionCapture } from './capture';
import { toSyncError } from './error';
import { FocusMirror } from './focus';
import { InteractionReplay } from './replay';
import { InteractionTargets } from './targets';

import type { MessageBridge } from '@common/bridge';

type Role = 'disabled' | 'follower' | 'primary';

export class InteractionSession {
  private readonly capture: InteractionCapture;
  private readonly focus = new FocusMirror();
  private readonly replay: InteractionReplay;
  private readonly unsubscribe: () => void;
  private current: AbortController | undefined;
  private role: Role = 'disabled';

  constructor(private readonly root: HTMLElement, canvas: HTMLElement, private readonly bridge: MessageBridge) {
    const targets = new InteractionTargets(root);
    this.replay = new InteractionReplay(targets, canvas, this.focus);
    this.capture = new InteractionCapture(targets, canvas, event => bridge.send(event), this.focus);
    this.unsubscribe = bridge.subscribe(this.receive);
  }

  private get replayButton() {
    return this.root.querySelector<HTMLButtonElement>('button[data-repro="run"]');
  }

  dispose() {
    this.unsubscribe();
    this.resetReplay();
    this.capture.dispose();
    this.focus.setFollowing(false);
  }

  ready() {
    this.bridge.send({ type: 'ready', reproducible: Boolean(this.replayButton) });
  }

  private readonly receive = (message: unknown) => {
    if (!isSyncCommand(message)) return;

    if (message.type === 'reproduce') {
      if (this.role === 'disabled') this.replayButton?.click();
      return;
    }

    if (message.type === 'sync') {
      if (!message.enabled) {
        this.role = 'disabled';
      } else {
        this.role = message.primary ? 'primary' : 'follower';
      }

      this.focus.setFollowing(this.role === 'follower');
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

      this.bridge.send({ type: 'result', id: message.id, error: toSyncError(error) });
    });
  };

  private resetReplay() {
    this.current?.abort();
    this.current = undefined;
    this.replay.reset();
  }
}
