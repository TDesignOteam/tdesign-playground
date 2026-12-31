import { isPointerCoordinate, isSyncAction, POINTER_INTERVAL } from '@playground/common/protocol';

import { isRecordedFiles, recordAction } from './files';

import type { Point, SyncAction } from '@playground/common/protocol';
import type { RecordedAction } from './files';

/**
 * 分享链接保存的操作序列及录制时的目标面板配置
 */
export interface Recording {
  // 录制时是否同步所有面板
  enabled: boolean;
  // 同步操作的来源，独立录制时为首个操作的面板
  primaryId: number;
  steps: Step[];
  trail?: PointerSample[];
}

// 与操作共用录制起点，仅保存相邻轨迹点之间的毫秒数
type PointerSample = [delay: number, x: number, y: number, panelId?: number];

interface TimedPoint extends Point {
  panelId?: number;
  time: number;
}

interface Step {
  action: RecordedAction;
  // 距上一步操作的毫秒数
  delay: number;
  // 同步步骤广播到所有面板，未指定面板的独立步骤使用录制来源
  panelId?: number;
}

export const MAX_DURATION = 60_000;

// 回放结束前保留末次操作和指针的展示时间，不代表画面已稳定
export const PLAYBACK_COMPLETION_DELAY_MS = 480;

const MAX_POINTS = MAX_DURATION / POINTER_INTERVAL + 1;
const MAX_STEP_SIZE = 160_000;

function independentTargets(steps: Step[], primaryId: number) {
  return new Set(steps.map(step => step.panelId ?? primaryId));
}

function isRecordedAction(action: unknown): action is RecordedAction {
  if (isSyncAction(action)) return action.type !== 'files';
  return isRecordedFiles(action);
}

export function isRecording(value: unknown, ids: Set<number>): value is Recording {
  if (!value || typeof value !== 'object') return false;

  const { enabled: syncEnabled, primaryId, steps, trail } = value as Partial<Recording>;

  if (typeof syncEnabled !== 'boolean'
    || typeof primaryId !== 'number' || !ids.has(primaryId)
    || !Array.isArray(steps) || !steps.length) return false;

  let duration = 0;

  for (const step of steps) {
    if (!step || !Number.isInteger(step.delay) || step.delay < 0) return false;
    if (step.panelId !== undefined && (syncEnabled || !ids.has(step.panelId))) return false;

    duration += step.delay;
    if (duration > MAX_DURATION || !isRecordedAction(step.action)) return false;
  }

  if (trail !== undefined) {
    if (!Array.isArray(trail) || trail.length > MAX_POINTS) return false;

    // 轨迹只能指向操作涉及的面板，不能扩大独立回放范围
    const targets = independentTargets(steps, primaryId);
    let elapsed = 0;

    for (const point of trail) {
      if (!Array.isArray(point) || point.length !== (syncEnabled ? 3 : 4)) return false;

      const [delay, x, y, id] = point;

      if (!Number.isInteger(delay) || delay < 0 || (elapsed += delay) > MAX_DURATION
        || !isPointerCoordinate(x) || !isPointerCoordinate(y) || (!syncEnabled && (id === undefined || !targets.has(id)))) return false;
    }
  }
  return true;
}

export function replayTargets(recording: Recording, ids: Iterable<number>) {
  if (recording.enabled) return [...ids];
  return [...independentTargets(recording.steps, recording.primaryId)];
}

/**
 * 判断删除指定面板是否会使录制失效
 */
export function recordingRequiresPanel(recording: Recording, id: number) {
  if (recording.enabled) return false;
  return independentTargets(recording.steps, recording.primaryId).has(id);
}

/**
 * 同一采样区间内只合并连续同向的拖动，保留起点、转折点和最后位置
 */
function canMergeDrag(steps: Step[], action: SyncAction, panelId?: number) {
  if (action.type !== 'drag') return false;

  const last = steps.at(-1);
  const previous = steps.at(-2);
  if (last?.action.type !== 'drag' || previous?.action.type !== 'drag') return false;
  if (last.panelId !== panelId || previous.panelId !== panelId) return false;

  const dx = last.action.x - previous.action.x;
  const dy = last.action.y - previous.action.y;
  const nextX = action.x - last.action.x;
  const nextY = action.y - last.action.y;
  // 保留任一轴反向或方向变化达到 45 度的采样点
  if (dx * nextX < 0 || dy * nextY < 0) return false;
  return dx * nextX + dy * nextY > Math.SQRT1_2 * Math.hypot(dx, dy) * Math.hypot(nextX, nextY);
}

/**
 * 达到录制上限时只保留已完成的操作序列
 */
function completeStepCount(steps: Step[]) {
  const pending = new Set<string>();
  let count = 0;

  for (const [index, { action, panelId }] of steps.entries()) {
    if (action.type === 'mouse') {
      const key = panelId + ':mouse:' + action.button;
      if (action.event === 'mousedown') pending.add(key);
      if (action.event === 'mouseup') pending.delete(key);
    }

    if (action.type === 'key') {
      const key = panelId + ':key:' + action.code;
      if (action.event === 'keydown') pending.add(key);
      if (action.event === 'keyup') pending.delete(key);
    }

    if (action.type === 'composition') {
      const key = panelId + ':composition';
      if (action.event === 'compositionstart') pending.add(key);
      if (action.event === 'compositionend') pending.delete(key);
    }

    if (!pending.size) count = index + 1;
  }
  return count;
}

export class Recorder {
  private readonly points: TimedPoint[] = [];

  private readonly started: number;
  private readonly steps: Step[] = [];
  private duration = 0;
  private limited = false;
  private size = 0;

  constructor(started: number) {
    this.started = started;
  }

  get limitReached() {
    return this.limited;
  }

  get stepCount() {
    return this.steps.length;
  }

  get trail() {
    // 路过其它面板不应使它成为复现目标
    const panels = new Set(this.steps.map(step => step.panelId));
    const trail: PointerSample[] = [];
    let previous = 0;

    for (const { panelId: id, time, x, y } of this.points) {
      if (this.limited && time > this.duration) break;
      if (!panels.has(id)) continue;
      const delay = time - previous;
      trail.push(id === undefined ? [delay, x, y] : [delay, x, y, id]);
      previous = time;
    }
    return trail;
  }

  append(action: SyncAction, time: number, panelId?: number) {
    if (this.limited) return false;

    const elapsed = Math.round(time - this.started);
    const sameInterval = Math.floor(this.duration / POINTER_INTERVAL) === Math.floor(elapsed / POINTER_INTERVAL);
    const replaced = sameInterval && canMergeDrag(this.steps, action, panelId) ? this.steps.at(-1) : undefined;
    const delay = elapsed - this.duration + (replaced?.delay ?? 0);
    const step = {
      action: recordAction(action),
      delay,
      panelId,
    };
    const size = this.size + JSON.stringify(step).length - (replaced ? JSON.stringify(replaced).length : 0);

    if (elapsed > MAX_DURATION || size > MAX_STEP_SIZE) {
      this.markLimitReached();
      return false;
    }

    if (replaced) this.steps.pop();

    this.duration = elapsed;
    this.size = size;
    this.steps.push(step);
    return true;
  }

  finish() {
    if (this.limited) this.steps.length = completeStepCount(this.steps);

    // 录制按钮在沙盒外，离开面板产生的悬停、失焦不属于最后一步操作
    while (this.steps.length) {
      const action = this.steps.at(-1)!.action;
      if ((action.type !== 'hover' && action.type !== 'focus') || action.target !== null) break;
      this.steps.pop();
    }

    if (this.limited) this.duration = this.steps.reduce((time, step) => time + step.delay, 0);
    return this.steps;
  }

  markLimitReached() {
    this.limited = true;
  }

  move(x: number, y: number, time: number, panelId?: number) {
    const elapsed = Math.round(time - this.started);
    if (elapsed > MAX_DURATION) return;

    // 每个 50ms 时间段保留最后一点，停下时仍能到达实际终点
    const last = this.points.at(-1);

    if (last && last.panelId === panelId && Math.floor(last.time / POINTER_INTERVAL) === Math.floor(elapsed / POINTER_INTERVAL)) {
      Object.assign(last, {
        time: elapsed,
        x,
        y,
      });
      return;
    }

    if (this.points.length < MAX_POINTS) {
      this.points.push({
        panelId,
        time: elapsed,
        x,
        y,
      });
    }
  }
}
