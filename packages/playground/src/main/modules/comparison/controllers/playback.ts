import { PLAYBACK_COMPLETION_DELAY_MS, playbackAction } from '../../../../common/record';

import type { SyncAction } from '../../../../common/protocol';
import type { Recording } from '../../../../common/record';

/**
 * 按录制时间推进操作和指针轨迹，仅操作需要等待面板确认
 */
export class Playback {
  private cursor = 0;
  private due = 0;
  private pointerTimer?: ReturnType<typeof setTimeout>;
  private stepsComplete = false;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly recording: Recording,
    private readonly targets: number[],
    private readonly dispatch: (action: SyncAction, targets: number[]) => void,
    private readonly showPointer: (targets: number[], x: number, y: number) => void,
    private readonly onComplete: () => void,
  ) {}

  get stepNumber() {
    return this.cursor;
  }

  next() {
    const step = this.recording.steps[this.cursor];

    if (!step) {
      this.stepsComplete = true;
      this.finish();
      return;
    }

    // 以上一步的计划时间为基准，避免把面板确认的耗时累加到录制间隔
    this.due += step.delay;
    this.timer = setTimeout(() => {
      this.cursor++;
      this.dispatch(playbackAction(step.action), this.targetsFor(step.panelId));
    }, Math.max(0, Math.ceil(this.due - performance.now())));
  }

  start() {
    const start = performance.now();
    this.due = start;
    // 同一时刻先派发悬停操作，让蓝点使用当前元素的坐标系
    this.next();
    this.startPointer(start);
  }

  stop() {
    clearTimeout(this.timer);
    clearTimeout(this.pointerTimer);
  }

  private finish() {
    if (this.stepsComplete && this.pointerTimer === undefined) {
      this.timer = setTimeout(this.onComplete, PLAYBACK_COMPLETION_DELAY_MS);
    }
  }

  private startPointer(start: number) {
    const { trail } = this.recording;
    if (!trail?.length) return;

    let index = 0;
    let due = start + trail[0][0];
    const move = () => {
      const now = performance.now();

      // 后台标签页恢复时直接显示最新位置，避免集中补发过期点
      while (index + 1 < trail.length && due + trail[index + 1][0] <= now) {
        due += trail[++index][0];
      }

      const [, x, y, panelId] = trail[index++];
      this.showPointer(this.targetsFor(panelId), x, y);
      if (index === trail.length) {
        this.pointerTimer = undefined;
        this.finish();
        return;
      }

      due += trail[index][0];
      this.pointerTimer = setTimeout(move, Math.max(0, Math.ceil(due - now)));
    };

    this.pointerTimer = setTimeout(move, Math.max(0, Math.ceil(due - performance.now())));
  }

  private targetsFor(panelId?: number) {
    return this.recording.enabled ? this.targets : [panelId ?? this.recording.primaryId];
  }
}
