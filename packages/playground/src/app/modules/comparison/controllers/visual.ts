import { canCompareLayout, changedRanges, compareResults, compareVisuals } from '../utils';

import type { VisualCommand, VisualEvent, VisualMark, VisualSnapshot } from '@common/protocol';
import type { VisualDifference } from '../utils';

type PanelDifference = VisualDifference & { peerPanelId: number };

export interface VisualState {
  enabled: boolean;
  result: {
    changes: PanelDifference[];
    layoutSkipped: boolean;
    limited: boolean;
    mode: 'observations' | 'visual';
    selected: number;
  } | null;
  status: 'idle' | 'waiting' | 'comparing' | 'settling' | 'stale' | 'timeout';
}

const SAMPLE_DELAY = 160;
const COMPARE_TIMEOUT = 5000;

/**
 * 协调面板采样、结果失效与差异标记，手动和自动对比共用同一轮采样
 */
export class VisualController {
  private deadline?: ReturnType<typeof setTimeout>;
  private frames = new Map<number, VisualSnapshot>();
  private hovered = -1;
  private ids: number[] = [];
  private preferResults = false;
  private previousSignature = '';
  private serial = 0;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private state: VisualState,
    private readonly isBusy: () => boolean,
    private readonly notify: (state: VisualState) => void,
    private readonly send: (previewId: number, message: VisualCommand) => void,
  ) {}

  compare(preferResults = false) {
    this.cancel('comparing');
    this.preferResults = preferResults;
    this.schedule();
  }

  dispose() {
    this.cancel('idle');
  }

  edited() {
    if (this.ids.length < 2 || this.state.status === 'waiting') return;

    // 采样期间的同步尾事件不能覆盖手动对比，等待画面重新稳定
    if (this.state.status === 'comparing') {
      this.previousSignature = '';
      return;
    }

    if (!this.state.enabled) {
      if (this.state.result) this.cancel('stale');
      return;
    }

    // 连续拖动只清除一次旧标记，待最后一次变更结束后再采样
    if (this.state.status !== 'settling') this.cancel('settling');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.compare(), 240);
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

    if (!message.snapshot) {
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

    this.update({ result: { ...result, selected } });
    this.paint(true);
  }

  setConnections(ids: number[], ready: number[], primary: number, preferResults = false) {
    const connected = ids.length > 1 && ids.every(id => ready.includes(id));

    // 先清除上一组面板的标记，新一轮采样使用更新后的面板顺序
    if (connected && this.state.enabled) {
      this.compare(preferResults);
    } else {
      this.cancel(connected ? 'idle' : 'waiting');
    }

    this.ids = [primary, ...ids.filter(id => id !== primary)];
  }

  setEnabled(enabled: boolean) {
    if (enabled === this.state.enabled) return;

    this.update({ enabled });
    if (this.state.status === 'waiting') return;

    if (enabled) {
      this.compare();
    } else {
      this.cancel('idle');
    }
  }

  private cancel(status: VisualState['status']) {
    clearTimeout(this.timer);
    clearTimeout(this.deadline);
    this.deadline = undefined;
    this.hovered = -1;
    this.previousSignature = '';
    this.frames.clear();
    this.serial++;
    // 自动对比超时后只保留沙盒的变更监听，不继续轮询快照
    const keepWatching = this.state.enabled && status === 'timeout';

    if (!keepWatching && (this.state.result || this.state.status === 'comparing' || this.state.status === 'timeout')) {
      for (const id of this.ids) {
        this.send(id, { type: 'visual-highlight', side: id === this.ids[0] ? 'before' : 'after', marks: [], id: 0 });
      }
    }

    this.update({ status, result: null });
  }

  private finish() {
    const [primary, ...peers] = this.ids;
    const base = this.frames.get(primary)!;
    const results = this.preferResults ? peers.map(id => compareResults(base, this.frames.get(id)!)) : [];
    const useObservations = this.preferResults && results.every(result => result !== undefined);
    const changes = peers.flatMap((peer, i) => {
      const list = useObservations ? results[i]! : compareVisuals(base, this.frames.get(peer)!);
      return list.map(change => ({ ...change, peerPanelId: peer }));
    });
    const limited = [...this.frames.values()].some(snapshot => snapshot.limited);
    const layoutSkipped = !useObservations && peers.some(id => !canCompareLayout(base, this.frames.get(id)!));
    this.update({ status: 'idle', result: { changes, selected: -1, limited, layoutSkipped, mode: useObservations ? 'observations' : 'visual' } });
    this.paint();
  }

  private paint(scroll = false) {
    const { result } = this.state;
    if (!result) return;

    const active = this.hovered >= 0 ? this.hovered : result.selected;

    for (const id of this.ids) {
      const marks = new Map<string, VisualMark>();
      let focus: number | undefined;

      result.changes.forEach(({ primaryIndex, peerIndex, peerPanelId, beforeText, afterText, gap, relatedNodes }, i) => {
        if (id !== this.ids[0] && id !== peerPanelId) return;

        const index = id === this.ids[0] ? primaryIndex : peerIndex;
        if (active >= 0 && i !== active) return;

        if (index === undefined) {
          if (!gap) return;

          if (scroll && i === active) focus = gap.anchorIndex;
          // 同一锚点的真实边框与缺失线可以同时显示
          marks.set(`${gap.anchorIndex}:${gap.edge}`, { index: gap.anchorIndex, gap: gap.edge, active: i === active });
          return;
        }

        if (scroll && i === active) focus = index;

        const node = this.frames.get(id)?.nodes[index];
        const value = id === this.ids[0] ? beforeText : afterText;
        const other = id === this.ids[0] ? afterText : beforeText;
        const mark: VisualMark = { index, active: i === active };

        if (value && value === (node?.observation?.value ?? node?.detail?.text)) {
          const ranges = changedRanges(value, other ?? '');
          if (ranges.length && ranges.length <= 32) mark.text = { ranges, value };
        }

        marks.set(String(index), mark);
        for (const pair of relatedNodes ?? []) {
          const relatedIndex = id === this.ids[0] ? pair.primaryIndex : pair.peerIndex;
          marks.set(String(relatedIndex), { index: relatedIndex, active: mark.active });
        }
      });

      this.send(id, { type: 'visual-highlight', side: id === this.ids[0] ? 'before' : 'after', id: this.serial, marks: [...marks.values()], focus });
    }
  }

  private schedule() {
    clearTimeout(this.timer);
    this.serial++;
    this.frames.clear();
    this.timer = setTimeout(() => {
      // 回放和同步期间不消耗首轮采样的超时预算
      if (this.isBusy() || document.hidden) return this.schedule();

      this.deadline ??= setTimeout(() => this.cancel('timeout'), COMPARE_TIMEOUT);

      for (const id of this.ids) {
        this.send(id, { type: 'visual-sample', id: this.serial });
      }
    }, SAMPLE_DELAY);
  }

  private update(patch: Partial<VisualState>) {
    this.state = { ...this.state, ...patch };
    this.notify(this.state);
  }
}
