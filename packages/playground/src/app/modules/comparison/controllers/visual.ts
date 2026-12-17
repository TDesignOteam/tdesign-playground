import { changedRanges, compareResults, compareVisuals } from '../utils';

import type { VisualCommand, VisualEvent, VisualMark, VisualSnapshot } from '@common/protocol';
import type { Difference } from '../utils';

interface Entry extends Difference {
  peer: number;
}

export interface VisualState {
  enabled: boolean;
  result: {
    changes: Entry[];
    limited: boolean;
    mode: '结果' | '画面';
    selected: number;
  } | null;
  status: string;
}

export const WAITING_FOR_PANELS = '等待面板运行就绪';

const SAMPLE_DELAY = 160;

export class VisualController {
  private deadline?: ReturnType<typeof setTimeout>;
  private dirty = false;
  private frames = new Map<number, VisualSnapshot>();
  private hovered = -1;
  private ids: number[] = [];
  private previous = '';
  private resultsOnly = false;
  private run?: { all: boolean; manual: boolean; pending: Set<number> };
  private serial = 0;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(
    private state: VisualState,
    private readonly isBusy: () => boolean,
    private readonly notify: (state: VisualState) => void,
    private readonly send: (previewId: number, message: VisualCommand) => void,
  ) {}

  begin(target: number) {
    this.cancel('复现中');
    this.run = { pending: new Set(target ? [target] : this.ids), all: !target, manual: false };
    this.deadline = setTimeout(() => this.cancel('复现超时'), 16000);
    return this.serial;
  }

  compare(resultsOnly = false) {
    this.cancel('对比中');
    this.resultsOnly = resultsOnly;
    this.deadline = setTimeout(() => this.cancel('画面未稳定，请重试'), 5000);
    this.schedule();
  }

  dispose() {
    this.cancel('');
  }

  edited() {
    if (this.ids.length < 2 || this.run) return;

    this.cancel(this.state.enabled ? '等待画面稳定' : '已编辑，请手动对比');
    this.dirty = true;
    if (this.state.enabled) this.timer = setTimeout(() => this.compare(), 240);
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

    if (message.id !== this.serial || !this.ids.includes(id)) return;

    if (message.type === 'reproduced') {
      if (!this.run?.pending.delete(id)) return;
      if (message.state === 'error') return this.cancel('复现失败，请重试');

      this.run.manual ||= message.state === 'manual';
      if (this.run.pending.size) return;

      if (this.run.all && !this.run.manual) {
        this.compare(true);
      } else if (this.state.enabled && !this.run.manual) {
        this.compare();
      } else {
        this.cancel('请手动对比');
        this.dirty = true;
      }
      return;
    }

    if (!this.deadline || this.run) return;

    if (!message.snapshot) {
      this.previous = '';
      this.schedule();
      return;
    }

    this.frames.set(id, message.snapshot);
    if (this.frames.size !== this.ids.length) return;

    // 仅比较同一轮的完整快照，连续两次相同后停止采样
    const signature = JSON.stringify(this.ids.map(key => this.frames.get(key)));

    if (signature !== this.previous) {
      this.previous = signature;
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

  setConnections(ids: number[], ready: number[], primary: number) {
    this.cancel(WAITING_FOR_PANELS);
    this.ids = [primary, ...ids.filter(id => id !== primary)];
    if (ids.length > 1 && ids.every(id => ready.includes(id))) this.compare();
  }

  setEnabled(enabled: boolean) {
    const { result } = this.state;
    this.hovered = -1;
    this.update({ enabled, result: result && { ...result, selected: -1 } });
    if (this.dirty) {
      clearTimeout(this.timer);
      if (enabled) {
        this.compare();
      } else {
        this.update({ status: '已编辑，请手动对比' });
      }
      return;
    }

    this.paint();
  }

  private cancel(status: string) {
    clearTimeout(this.timer);
    clearTimeout(this.deadline);
    this.deadline = undefined;
    this.run = undefined;
    this.dirty = false;
    this.hovered = -1;
    this.previous = '';
    this.frames.clear();
    this.serial++;
    if (this.state.result) {
      for (const id of this.ids) {
        this.send(id, { type: 'visual-highlight', side: id === this.ids[0] ? 'before' : 'after', marks: [], id: 0 });
      }
    }

    this.update({ status, result: null });
  }

  private finish() {
    const [primary, ...peers] = this.ids;
    const base = this.frames.get(primary)!;
    const results = this.resultsOnly ? peers.map(id => compareResults(base, this.frames.get(id)!)) : [];
    const measured = this.resultsOnly && results.every(Boolean);
    const changes = peers.flatMap((peer, i) => {
      const list = measured ? results[i]! : compareVisuals(base, this.frames.get(peer)!);
      return list.map(change => ({ ...change, peer }));
    });
    const limited = [...this.frames.values()].some(snapshot => snapshot.limited);
    this.update({ status: '', result: { changes, selected: -1, limited, mode: measured ? '结果' : '画面' } });
    this.paint();
  }

  private paint(scroll = false) {
    const { result, enabled } = this.state;
    if (!result) return;

    const active = this.hovered >= 0 ? this.hovered : result.selected;

    for (const id of this.ids) {
      const marks = new Map<string, VisualMark>();
      let focus: number | undefined;

      result.changes.forEach(({ left, right, peer, before, after, gap }, i) => {
        if (id !== this.ids[0] && id !== peer) return;

        const index = id === this.ids[0] ? left : right;
        if (active >= 0 ? i !== active : !enabled) return;

        if (index === undefined) {
          if (!gap) return;

          if (scroll && i === active) focus = gap.index;
          // 同一锚点的真实边框与缺失线可以同时显示
          marks.set(`${gap.index}:${gap.edge}`, { index: gap.index, gap: gap.edge, active: i === active });
          return;
        }

        if (scroll && i === active) focus = index;

        const node = this.frames.get(id)?.nodes[index];
        const value = id === this.ids[0] ? before : after;
        const other = id === this.ids[0] ? after : before;
        const mark: VisualMark = { index, active: i === active };

        if (value && value === (node?.observation?.value ?? node?.detail?.text)) {
          const ranges = changedRanges(value, other ?? '');
          if (ranges.length && ranges.length <= 32) mark.text = { ranges, value };
        }

        marks.set(String(index), mark);
      });

      this.send(id, { type: 'visual-highlight', side: id === this.ids[0] ? 'before' : 'after', id: this.serial, marks: [...marks.values()], focus });
    }
  }

  private schedule() {
    clearTimeout(this.timer);
    this.serial++;
    this.frames.clear();
    this.timer = setTimeout(() => {
      if (this.isBusy() || document.hidden) return this.schedule();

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
