import { isSyncCommand } from '@common/protocol';

import { InteractionCapture } from './capture';
import { toSyncError } from './error';
import { FocusMirror } from './focus';
import { showReplayPointer } from './pointer';
import { InteractionReplay } from './replay';
import { InteractionTargets } from './targets';

import type { MessageBridge } from '@common/bridge';
import type { PreviewAdapter } from '../../adapter';

type Role = 'disabled' | 'follower' | 'primary';

export class InteractionSession {
  private readonly capture: InteractionCapture;
  private readonly focus = new FocusMirror();
  private readonly replay: InteractionReplay;
  private readonly unsubscribe: () => void;
  private current: AbortController | undefined;
  private hidePointer?: () => void;
  private role: Role = 'disabled';
  private stopRun?: () => void;

  constructor(private readonly root: HTMLElement, canvas: HTMLElement, private readonly bridge: MessageBridge, controls: PreviewAdapter['controls']) {
    const targets = new InteractionTargets(root, controls);
    this.replay = new InteractionReplay(targets, canvas, this.focus);
    this.capture = new InteractionCapture(targets, canvas, event => bridge.send(event), this.focus);
    this.unsubscribe = bridge.subscribe(this.receive);
  }

  private get replayButton() {
    return this.root.querySelector<HTMLButtonElement>('button[data-repro="run"]');
  }

  dispose() {
    this.stopRun?.();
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
      this.reproduce(message.id);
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
      if (message.playback) this.hidePointer = showReplayPointer();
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

  private reproduce(id: number) {
    this.stopRun?.();
    const button = this.replayButton;
    const report = (state: 'done' | 'error' | 'manual') => {
      this.stopRun?.();
      this.bridge.send({ type: 'reproduced', id, state });
    };
    if (!button || button.disabled || this.role !== 'disabled') return report('error');

    if (!button.hasAttribute('data-repro-state')) {
      button.click();
      return report('manual');
    }

    // 只认本轮点击后的状态变化，不使用上次运行遗留的完成标记
    const observer = new MutationObserver(() => {
      const state = button.dataset.reproState;
      if (state === 'done' || state === 'error') report(state);
    });

    observer.observe(button, { attributes: true, attributeFilter: ['data-repro-state'] });
    const timer = setTimeout(() => report('error'), 15000);

    this.stopRun = () => {
      clearTimeout(timer);
      observer.disconnect();
      this.stopRun = undefined;
    };

    button.click();
  }

  private resetReplay() {
    this.hidePointer?.();
    this.hidePointer = undefined;
    this.current?.abort();
    this.current = undefined;
    this.replay.reset();
  }
}
