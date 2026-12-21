import { isSyncAction } from './protocol/interaction.ts';

import type { SyncAction } from './protocol/interaction';

/**
 * 分享链接保存的操作序列及录制时的目标面板配置
 */
export interface Recording {
  // 录制时是否同步所有面板
  enabled: boolean;
  // 同步操作的来源，独立录制时为首个操作的面板
  primaryId: number;
  steps: Step[];
}

interface Step {
  action: SyncAction;
  // 距上一步操作的毫秒数
  delay: number;
  // 同步步骤广播到所有面板，未指定面板的独立步骤使用录制来源
  panelId?: number;
}

export const MAX_STEPS = 300;

export const MAX_DURATION = 60_000;

export function isRecording(value: unknown, ids: Set<number>): value is Recording {
  if (!value || typeof value !== 'object') return false;

  const { enabled: syncEnabled, primaryId, steps } = value as Partial<Recording>;

  if (typeof syncEnabled !== 'boolean'
    || typeof primaryId !== 'number' || !ids.has(primaryId)
    || !Array.isArray(steps) || !steps.length || steps.length > MAX_STEPS) return false;

  let duration = 0;

  return steps.every(step => step && Number.isInteger(step.delay) && step.delay >= 0
    && (step.panelId === undefined || (!syncEnabled && ids.has(step.panelId)))
    && (duration += step.delay) <= MAX_DURATION && isSyncAction(step.action));
}

export function replayTargets(recording: Recording, ids: Iterable<number>) {
  if (recording.enabled) return [...ids];
  return [...new Set(recording.steps.map(step => step.panelId ?? recording.primaryId))];
}

export class Recorder {
  private readonly started: number;
  private readonly steps: Step[] = [];
  private duration = 0;

  private size = 0;

  constructor(started: number) {
    this.started = started;
  }

  append(action: SyncAction, time: number, panelId?: number) {
    const delay = Math.round(time - this.started) - this.duration;
    const step = { action, delay, panelId };
    this.duration += delay;
    this.size += JSON.stringify(step).length;
    if (this.steps.length >= MAX_STEPS || this.duration > MAX_DURATION || this.size > 160_000) return false;

    this.steps.push(step);
    return true;
  }

  finish() {
    // 录制按钮在沙盒外，离开面板产生的悬停、失焦不属于最后一步操作。
    while (this.steps.length) {
      const action = this.steps.at(-1)!.action;
      if ((action.type !== 'hover' && action.type !== 'focus') || action.target !== null) break;
      this.steps.pop();
    }
    return this.steps;
  }
}
