import { compareVisuals } from '../utils';

import type { VisualCommand, VisualSnapshot } from '../../common/protocol';

export interface VisualState {
  enabled: boolean;
  result: { count: number; limited: boolean } | null;
}

const VISUAL_SAMPLE_INTERVAL_MS = 350;

export class VisualController {
  private previews: number[] = [];
  private readyIds = new Set<number>();
  private visualTimer?: number;
  private observedVisual = new Map<string, boolean>();
  private lastSampleId = 0;
  private sample?: { frames: Partial<Record<number, VisualSnapshot>>; id: number; started: number };

  constructor(
    private readonly onUpdate: (state: VisualState) => void,
    private state: VisualState,
    private readonly send: (previewId: number, message: VisualCommand) => void,
    private readonly isBusy: () => boolean,
  ) {}

  private get visualPreviewIds() {
    return this.previews.slice(0, 2);
  }

  private get visualReady() {
    const ids = this.visualPreviewIds;
    return ids.length === 2 && ids.every(id => this.readyIds.has(id));
  }

  setConnections(ids: number[], readyIds: number[]) {
    this.stopVisualSampling();
    this.previews = ids;
    this.readyIds = new Set(readyIds);
    this.clearVisual();
    this.update({ result: null });
    this.startVisualSampling();
  }

  interactionStarted(scrolled: boolean) {
    this.sample = undefined;
    if (scrolled) this.discardUnconfirmedVisuals();
  }

  setEnabled(enabled: boolean) {
    this.stopVisualSampling();
    this.clearVisual();
    this.update({ enabled, result: null });
    this.startVisualSampling();
  }

  private startVisualSampling() {
    if (!this.state.enabled || !this.visualReady) return;
    this.requestVisual();
    this.visualTimer ??= window.setInterval(() => this.requestVisual(), VISUAL_SAMPLE_INTERVAL_MS);
  }

  private stopVisualSampling() {
    window.clearInterval(this.visualTimer);
    this.visualTimer = undefined;
    this.sample = undefined;
    this.observedVisual.clear();
  }

  private requestVisual() {
    if (!this.state.enabled || !this.visualReady || this.isBusy() || document.hidden) return;
    const now = performance.now();
    if (this.sample && now - this.sample.started < 1200) return;
    const id = ++this.lastSampleId;
    this.sample = { id, started: now, frames: {} };
    for (const previewId of this.visualPreviewIds) this.send(previewId, { type: 'visual-sample', id });
  }

  receive(previewId: number, id: number, snapshot: VisualSnapshot | null) {
    if (!this.sample || this.sample.id !== id || !this.visualPreviewIds.includes(previewId)) return;
    if (snapshot === null) {
      this.sample = undefined;
      this.discardUnconfirmedVisuals();
      return;
    }
    this.sample.frames[previewId] = snapshot;
    const [leftId, rightId] = this.visualPreviewIds;
    const left = this.sample.frames[leftId];
    const right = this.sample.frames[rightId];
    if (!left || !right) return;
    this.sample = undefined;
    const { leftMarks, rightMarks, count, limited, observed } = compareVisuals(left, right, this.observedVisual);
    this.observedVisual = observed;
    this.send(leftId, { type: 'visual-highlight', id, marks: leftMarks });
    this.send(rightId, { type: 'visual-highlight', id, marks: rightMarks });
    const last = this.state.result;
    if (!last || last.count !== count || last.limited !== limited) this.update({ result: { count, limited } });
  }

  private discardUnconfirmedVisuals() {
    for (const [key, confirmed] of this.observedVisual) {
      if (!confirmed) this.observedVisual.delete(key);
    }
  }

  private clearVisual() {
    for (const previewId of this.previews) this.send(previewId, { type: 'visual-highlight', id: 0, marks: [] });
  }

  private update(patch: Partial<VisualState>) {
    this.state = { ...this.state, ...patch };
    this.onUpdate(this.state);
  }

  dispose() {
    this.stopVisualSampling();
    this.clearVisual();
  }
}
