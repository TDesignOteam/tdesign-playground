import { MAX_STEPS } from '@common/recording';

import type { SyncAction, SyncCommand } from '@common/protocol';

type ApplyCommand = Extract<SyncCommand, { type: 'apply' }>;

/**
 * 逐条发送同步操作，全部目标面板确认后再发送下一条
 */
export class SyncQueue {
  private readonly pending: SyncAction[] = [];
  private active?: { awaiting: Set<number>; command: ApplyCommand };
  private serial = 0;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly followers: () => number[],
    private readonly send: (targets: number[], command: ApplyCommand) => void,
    private readonly onFailure: (id: number, error: Error, phase: 'timeout' | 'replay') => void,
    private readonly onDrain: () => void,
  ) {}

  get busy() {
    return Boolean(this.active || this.pending.length);
  }

  get current() {
    return this.active?.command;
  }

  acknowledge(previewId: number, actionId: number, error?: Error) {
    const active = this.active;
    if (!active || active.command.id !== actionId || !active.awaiting.delete(previewId)) return;

    if (error) this.onFailure(previewId, error, 'replay');
    if (active === this.active && !active.awaiting.size) this.advance();
  }

  clear() {
    clearTimeout(this.timer);
    this.active = undefined;
    this.pending.length = 0;
  }

  dispatch(action: SyncAction, targets: number[]) {
    const command: ApplyCommand = { type: 'apply', id: ++this.serial, action };
    const active = { command, awaiting: new Set(targets) };
    this.active = active;
    this.timer = setTimeout(() => {
      for (const id of active.awaiting) {
        this.onFailure(id, new Error('跟随面板在 7 秒内未返回操作结果'), 'timeout');
        // 录制或复现失败会中止整轮，普通同步只暂停超时面板
        if (this.active !== active) return;
      }

      this.advance();
    }, 7000);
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

    if (this.pending.length >= MAX_STEPS) return false;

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
