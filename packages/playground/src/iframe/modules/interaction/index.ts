import { isSyncCommand } from '@playground/common/protocol';

import { InteractionCapture } from './capture';
import { toSyncError } from './error';
import { FocusMirror } from './focus';
import { InteractionReplay } from './replay';
import { InteractionTargets } from './targets';

import type { MessageBridge } from '@playground/common/bridge';
import type { PlaybackState } from '@playground/common/protocol';
import type { IframeAdapter } from '@playground/iframe/type';

type Role = 'disabled' | 'follower' | 'primary';

export class InteractionSession {
  private readonly capture: InteractionCapture;
  private readonly focus = new FocusMirror();
  private readonly replay: InteractionReplay;
  private readonly unsubscribe: () => void;
  private current: AbortController | undefined;
  private role: Role = 'disabled';

  constructor(root: HTMLElement, canvas: HTMLElement, private readonly bridge: MessageBridge, controls: IframeAdapter['controls']) {
    const targets = new InteractionTargets(root, controls);
    this.replay = new InteractionReplay(targets, canvas, this.focus);
    this.capture = new InteractionCapture(targets, canvas, event => bridge.send(event), this.focus);
    this.unsubscribe = bridge.subscribe(this.receive);
    document.addEventListener('click', this.preventFilePicker, true);
  }

  dispose() {
    document.removeEventListener('click', this.preventFilePicker, true);
    this.unsubscribe();
    this.role = 'disabled';
    this.resetReplay();
    this.capture.dispose();
    this.focus.setFollowing(false);
  }

  private readonly preventFilePicker = (event: MouseEvent) => {
    // 跟随面板重放上传按钮点击时，组件可能再次激活隐藏的文件选择器
    if (this.role === 'follower' && event.target instanceof HTMLInputElement && event.target.type === 'file') {
      event.preventDefault();
    }
  };

  private readonly receive = (message: unknown) => {
    if (!isSyncCommand(message)) return;

    if (message.type === 'sync') {
      if (!message.enabled) {
        this.role = 'disabled';
      } else {
        this.role = message.primary ? 'primary' : 'follower';
      }

      this.focus.setFollowing(this.role === 'follower');
      this.resetReplay(message.playback);
      this.capture.configure(this.role === 'primary');
      return;
    }

    if (this.role !== 'follower') return;
    if (message.type === 'pointer') return this.replay.movePointer(message.x, message.y);

    this.current?.abort();
    const controller = new AbortController();
    this.current = controller;
    this.replay.apply(message.action, controller.signal).then(() => {
      if (!controller.signal.aborted) {
        this.bridge.send({
          id: message.id,
          type: 'result',
        });
      }
    }, (error: unknown) => {
      if (controller.signal.aborted) return;

      this.bridge.send({
        error: toSyncError(error),
        id: message.id,
        type: 'result',
      });
    });
  };

  private resetReplay(playback: PlaybackState = 'idle') {
    this.current?.abort();
    this.current = undefined;
    this.replay.reset(playback, this.role === 'follower');
  }
}
