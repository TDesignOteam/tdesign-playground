import { canCompareLayout, changedRanges, compareVisuals } from '../utils';

import type { VisualCommand, VisualEvent, VisualMark, VisualSnapshot } from '@playground/common/protocol';
import type { VisualDifference } from '../utils';

type PanelDifference = VisualDifference & { peerPanelId: number };

interface VisualComparison {
  changes: PanelDifference[];
  layoutSkipped: boolean;
  limited: boolean;
  primaryId: number;
}

export interface VisualState {
  enabled: boolean;
  result: Omit<VisualComparison, 'primaryId'> & { selected: number } | null;
  status: 'idle' | 'waiting' | 'comparing' | 'timeout';
}

const SAMPLE_DELAY = 160;
const COMPARE_TIMEOUT = 5000;

/**
 * 协调面板采样、结果更新与差异标记
 */
export class VisualController {
  private deadline?: ReturnType<typeof setTimeout>;
  private displayed?: {
    frames: Map<number, VisualSnapshot>;
    id: number;
  };

  private frames = new Map<number, VisualSnapshot>();
  private hovered = -1;
  private ids: number[] = [];
  private pending?: PromiseWithResolvers<VisualComparison>;
  private previousSignature = '';
  private sampling = false;
  private serial = 0;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private state: VisualState,
    private readonly isBusy: () => boolean,
    private readonly notify: (state: VisualState) => void,
    private readonly send: (previewId: number, message: VisualCommand) => void,
  ) {}

  /**
   * 从当前画面重新采样，等待本轮对比完成
   */
  async compare() {
    if (this.state.status === 'waiting') throw new Error('需要至少两个就绪面板');

    this.cancel('idle');
    if (!this.state.enabled) this.update({ enabled: true });
    const pending = Promise.withResolvers<VisualComparison>();
    this.pending = pending;
    this.deadline = setTimeout(() => this.cancel('timeout'), COMPARE_TIMEOUT);
    this.sample();
    return pending.promise;
  }

  dispose() {
    this.cancel('idle');
  }

  edited() {
    if (!this.state.enabled || this.ids.length < 2 || this.state.status === 'waiting') return;

    // 采样期间的变更需要重新确认画面稳定
    if (this.sampling) {
      this.previousSignature = '';
      return;
    }

    // 后台采样保留上次完成的结果和标记
    clearTimeout(this.timer);
    this.timer = setTimeout(this.sample, 240);
  }

  hover(index: number) {
    if (index === this.hovered || (index !== -1 && !this.state.result?.changes[index])) return;

    this.hovered = index;
    this.paint();
  }

  receive(id: number, message: VisualEvent) {
    if (message.type === 'visual-dirty') {
      this.edited();
      return;
    }

    if (!this.deadline || message.id !== this.serial || !this.ids.includes(id)) return;

    if (!message.snapshot || this.isBusy()) {
      this.previousSignature = '';
      this.schedule();
      return;
    }

    this.frames.set(id, message.snapshot);
    if (this.frames.size !== this.ids.length) return;

    // 仅比较同一轮的完整快照，连续两次相同后停止采样
    const signature = JSON.stringify(this.ids.map(key => this.frames.get(key)));

    if (signature !== this.previousSignature) {
      this.previousSignature = signature;
      this.schedule();
      return;
    }

    clearTimeout(this.deadline);
    this.deadline = undefined;
    this.finish();
  }

  select(selected: number) {
    const { result } = this.state;
    if (!result || (selected !== -1 && !result.changes[selected])) return;

    this.hovered = -1;

    this.update({ result: {
      ...result,
      selected,
    } });
    this.paint(true);
  }

  setConnections(ids: number[], ready: number[], primary: number) {
    const connected = ids.length > 1 && ids.every(id => ready.includes(id));

    const ordered = [primary, ...ids.filter(id => id !== primary)];

    // 连接和基准面板未变时保留当前结果及正在进行的采样
    if (connected && this.state.status !== 'waiting' && ordered.length === this.ids.length
      && ordered.every((id, index) => id === this.ids[index])) return;

    // 先清除上一组面板的标记，新一轮采样使用更新后的面板顺序
    this.cancel(connected ? 'idle' : 'waiting');
    this.ids = ordered;
    if (connected && this.state.enabled) this.sample();
  }

  setEnabled(enabled: boolean) {
    if (enabled === this.state.enabled) return;

    this.update({ enabled });
    if (this.state.status === 'waiting') return;

    this.cancel('idle');
    if (enabled) this.sample();
  }

  private cancel(status: VisualState['status']) {
    this.pending?.reject(new Error(status === 'timeout' ? '画面对比超时' : '画面对比已取消'));
    this.pending = undefined;
    clearTimeout(this.timer);
    clearTimeout(this.deadline);
    this.deadline = undefined;
    this.hovered = -1;
    this.previousSignature = '';
    this.frames = new Map();
    this.serial++;
    // 超时后清理旧标记并继续监听实际画面变化
    if (this.displayed || this.sampling || this.state.status === 'timeout') {
      const watch = this.state.enabled && status === 'timeout';

      for (const id of this.ids) {
        this.send(id, {
          id: 0,
          marks: [],
          side: id === this.ids[0] ? 'before' : 'after',
          type: 'visual-highlight',
          watch,
        });
      }
    }

    this.sampling = false;
    this.displayed = undefined;
    this.update({
      result: null,
      status,
    });
  }

  private finish() {
    const [primary, ...peers] = this.ids;
    const base = this.frames.get(primary)!;
    const changes = peers.flatMap(peer => compareVisuals(base, this.frames.get(peer)!)
      .map(change => ({
        ...change,
        peerPanelId: peer,
      })));
    const limited = [...this.frames.values()].some(snapshot => snapshot.limited);
    const layoutSkipped = peers.some(id => !canCompareLayout(base, this.frames.get(id)!));
    this.sampling = false;
    this.displayed = {
      frames: this.frames,
      id: this.serial,
    };
    const previous = this.state.result;

    if (!previous || previous.limited !== limited || previous.layoutSkipped !== layoutSkipped
      || JSON.stringify(previous.changes) !== JSON.stringify(changes)) {
      this.hovered = -1;
      this.update({
        result: {
          changes,
          layoutSkipped,
          limited,
          selected: -1,
        },
        status: 'idle',
      });
    }

    this.paint();
    this.pending?.resolve({
      changes,
      layoutSkipped,
      limited,
      primaryId: primary,
    });
    this.pending = undefined;
  }

  private paint(scroll = false) {
    const { result } = this.state;
    const displayed = this.displayed;
    if (!result || !displayed) return;

    const active = this.hovered >= 0 ? this.hovered : result.selected;

    for (const id of this.ids) {
      const marks = new Map<string, VisualMark>();
      let focus: number | undefined;

      result.changes.forEach(({ afterText, beforeText, gap, peerIndex, peerPanelId, primaryIndex, relatedNodes }, i) => {
        if (id !== this.ids[0] && id !== peerPanelId) return;

        const index = id === this.ids[0] ? primaryIndex : peerIndex;
        if (active >= 0 && i !== active) return;

        if (index === undefined) {
          if (!gap) return;

          if (scroll && i === active) focus = gap.anchorIndex;
          // 同一锚点的真实边框与缺失线可以同时显示
          marks.set(`${gap.anchorIndex}:${gap.edge}`, {
            active: i === active,
            gap: gap.edge,
            index: gap.anchorIndex,
          });
          return;
        }

        if (scroll && i === active) focus = index;

        const node = displayed.frames.get(id)?.nodes[index];
        const value = id === this.ids[0] ? beforeText : afterText;
        const other = id === this.ids[0] ? afterText : beforeText;
        const mark: VisualMark = {
          active: i === active,
          index,
        };

        if (value && value === node?.detail?.text) {
          const ranges = changedRanges(value, other ?? '');

          if (ranges.length && ranges.length <= 32) {
            mark.text = {
              ranges,
              value,
            };
          }
        }

        marks.set(String(index), mark);
        for (const pair of relatedNodes ?? []) {
          const relatedIndex = id === this.ids[0] ? pair.primaryIndex : pair.peerIndex;

          marks.set(String(relatedIndex), {
            active: mark.active,
            index: relatedIndex,
          });
        }
      });

      this.send(id, {
        focus,
        id: displayed.id,
        marks: [...marks.values()],
        side: id === this.ids[0] ? 'before' : 'after',
        type: 'visual-highlight',
      });
    }
  }

  private readonly sample = () => {
    if (!this.state.result) this.update({ status: 'comparing' });
    this.sampling = true;
    this.previousSignature = '';
    this.schedule();
  };

  private schedule() {
    clearTimeout(this.timer);
    this.serial++;
    this.frames = new Map();
    this.timer = setTimeout(() => {
      // 等待操作确认期间不消耗首轮采样的超时预算
      if (this.isBusy() || document.hidden) return this.schedule();

      this.deadline ??= setTimeout(() => this.cancel('timeout'), COMPARE_TIMEOUT);

      for (const id of this.ids) {
        this.send(id, {
          id: this.serial,
          type: 'visual-sample',
        });
      }
    }, SAMPLE_DELAY);
  }

  private update(patch: Partial<VisualState>) {
    this.state = {
      ...this.state,
      ...patch,
    };
    this.notify(this.state);
  }
}
