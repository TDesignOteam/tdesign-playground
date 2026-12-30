import { PREVIEW_RESPONSE_TIMEOUT } from '@playground/common/protocol';

import type { SyncAction, SyncCommand } from '@playground/common/protocol';

const MAX_PENDING_ACTIONS = 300;

type ApplyCommand = Extract<SyncCommand, { type: 'apply' }>;

/**
 * 逐条发送同步操作，全部目标面板确认后再发送下一条
 */
export class SyncQueue {
  private readonly pending: SyncAction[] = [];
  private active?: {
    awaiting: Set<number>;
    command: ApplyCommand;
    timedOut: boolean;
  };

  private serial = 0;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly followers: () => number[],
    private readonly send: (targets: number[], command: ApplyCommand) => void,
    private readonly onFailure: (id: number, error: Error, phase: 'timeout' | 'replay') => void,
    private readonly onDrain: () => void,
    private readonly requestResponse: (targets: number[]) => void,
  ) {}

  get busy() {
    return Boolean(this.active || this.pending.length);
  }

  get current() {
    return this.active?.command;
  }

  acknowledge(previewId: number, actionId: number, error?: Error, phase: 'timeout' | 'replay' = 'replay') {
    const active = this.active;
    if (!active || active.command.id !== actionId || !active.awaiting.delete(previewId)) return;

    if (error) this.onFailure(previewId, error, phase);
    if (active === this.active && !active.awaiting.size) this.advance();
  }

  clear() {
    clearTimeout(this.timer);
    this.active = undefined;
    this.pending.length = 0;
  }

  confirmTimeout(previewId: number) {
    const active = this.active;
    if (!active?.timedOut) return;

    this.acknowledge(previewId, active.command.id, new Error('跟随面板未返回操作结果'), 'timeout');
  }

  dispatch(action: SyncAction, targets: number[]) {
    const command: ApplyCommand = {
      action,
      id: ++this.serial,
      type: 'apply',
    };
    const active = {
      awaiting: new Set(targets),
      command,
      timedOut: false,
    };

    this.active = active;
    this.timer = setTimeout(() => {
      // 面板繁忙时保留队列，先由心跳提示无响应。恢复回应后再确认是否丢失操作结果。
      active.timedOut = true;
      this.requestResponse([...active.awaiting]);
    }, PREVIEW_RESPONSE_TIMEOUT);
    this.send(targets, command);
  }

  enqueue(action: SyncAction, mergeDrag: boolean) {
    if (!this.active) {
      const followers = this.followers();
      if (followers.length) this.dispatch(action, followers);
      return true;
    }

    // 录制时仅合并采样器替换的拖动点，保留相同的转折顺序
    if (mergeDrag && action.type === 'drag' && this.pending.at(-1)?.type === 'drag') {
      this.pending[this.pending.length - 1] = action;
      return true;
    }

    if (this.pending.length >= MAX_PENDING_ACTIONS) return false;

    this.pending.push(action);
    return true;
  }

  remove(previewId: number) {
    if (this.active) this.acknowledge(previewId, this.active.command.id);
  }

  private advance() {
    clearTimeout(this.timer);
    this.active = undefined;
    const action = this.pending.shift();

    if (action) {
      const followers = this.followers();
      if (followers.length) return this.dispatch(action, followers);

      this.pending.length = 0;
    }

    this.onDrain();
  }
}
