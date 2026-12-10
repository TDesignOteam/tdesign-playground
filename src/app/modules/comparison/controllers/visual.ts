import { compareVisuals } from '../utils';

import type { VisualCommand, VisualSnapshot } from '../../../../common/protocol';

export interface VisualState {
  enabled: boolean;
  result: { count: number; limited: boolean } | null;
}

const VISUAL_SAMPLE_INTERVAL_MS = 350;

/**
 * 按固定间隔采集各面板外观
 */
export class VisualController {
  private lastSampleId = 0;
  private observedVisual = new Map<number, Map<string, boolean>>();
  private previews: number[] = [];
  private primaryId?: number;
  private readyIds = new Set<number>();
  private sample?: { frames: Partial<Record<number, VisualSnapshot>>; id: number; started: number };
  private visualTimer?: ReturnType<typeof setInterval>;

  constructor(
    private state: VisualState,
    private readonly isBusy: () => boolean,
    private readonly notifyStateChange: (state: VisualState) => void,
    private readonly send: (previewId: number, message: VisualCommand) => void,
  ) {}

  private get visualPreviewIds() {
    const primaryId = this.primaryId;
    if (primaryId === undefined || !this.readyIds.has(primaryId)) return [];
    return [primaryId, ...this.previews.filter(id => id !== this.primaryId && this.readyIds.has(id))];
  }

  private get visualReady() {
    const ids = this.visualPreviewIds;
    return ids.length >= 2;
  }

  dispose() {
    this.stopVisualSampling();
    this.clearVisual();
  }

  interactionStarted(scrolled: boolean) {
    this.sample = undefined;
    if (scrolled) this.discardUnconfirmedVisuals();
  }

  receive(previewId: number, id: number, snapshot: VisualSnapshot | null) {
    if (!this.sample || this.sample.id !== id || !this.visualPreviewIds.includes(previewId)) return;

    if (snapshot === null) {
      this.sample = undefined;
      this.discardUnconfirmedVisuals();
      return;
    }

    this.sample.frames[previewId] = snapshot;
    const [primaryId, ...followerIds] = this.visualPreviewIds;
    if (this.visualPreviewIds.some(previewId => !this.sample?.frames[previewId])) return;

    const frames = this.sample.frames;
    this.sample = undefined;
    const primary = frames[primaryId]!;
    const primaryMarks = new Set<number>();
    let count = 0;
    let limited = primary.limited;

    for (const followerId of followerIds) {
      const result = compareVisuals(primary, frames[followerId]!, this.observedVisual.get(followerId) ?? new Map());
      this.observedVisual.set(followerId, result.observed);
      for (const mark of result.leftMarks) {
        primaryMarks.add(mark);
      }

      this.send(followerId, { type: 'visual-highlight', id, marks: result.rightMarks });
      count += result.count;
      limited ||= result.limited;
    }

    this.send(primaryId, { type: 'visual-highlight', id, marks: [...primaryMarks] });
    const last = this.state.result;
    if (!last || last.count !== count || last.limited !== limited) this.update({ result: { count, limited } });
  }

  setConnections(ids: number[], readyIds: number[], primaryId: number) {
    this.stopVisualSampling();
    this.previews = ids;
    this.primaryId = primaryId;
    this.readyIds = new Set(readyIds);
    this.clearVisual();
    this.update({ result: null });
    this.startVisualSampling();
  }

  setEnabled(enabled: boolean) {
    this.stopVisualSampling();
    this.clearVisual();
    this.update({ enabled, result: null });
    this.startVisualSampling();
  }

  private clearVisual() {
    for (const previewId of this.previews) {
      this.send(previewId, { type: 'visual-highlight', id: 0, marks: [] });
    }
  }

  private discardUnconfirmedVisuals() {
    for (const observed of this.observedVisual.values()) {
      for (const [key, confirmed] of observed) {
        if (!confirmed) observed.delete(key);
      }
    }
  }

  private requestVisual() {
    if (!this.state.enabled || !this.visualReady || this.isBusy() || document.hidden) return;

    const now = performance.now();
    if (this.sample && now - this.sample.started < 1200) return;

    const id = ++this.lastSampleId;
    this.sample = { id, started: now, frames: {} };
    for (const previewId of this.visualPreviewIds) {
      this.send(previewId, { type: 'visual-sample', id });
    }
  }

  private startVisualSampling() {
    if (!this.state.enabled || !this.visualReady) return;

    this.requestVisual();
    this.visualTimer ??= setInterval(() => this.requestVisual(), VISUAL_SAMPLE_INTERVAL_MS);
  }

  private stopVisualSampling() {
    clearInterval(this.visualTimer);
    this.visualTimer = undefined;
    this.sample = undefined;
    this.observedVisual.clear();
  }

  private update(patch: Partial<VisualState>) {
    this.state = { ...this.state, ...patch };
    this.notifyStateChange(this.state);
  }
}
