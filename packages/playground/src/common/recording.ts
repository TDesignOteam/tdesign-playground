import { isSyncAction } from './protocol/interaction.ts';

import type { SyncAction } from './protocol/interaction';

export interface Recording {
  enabled: boolean;
  primaryId: number;
  steps: Step[];
}

interface Step {
  action: SyncAction;
  delay: number;
}

export const MAX_STEPS = 300;

const MAX_DELAY = 3000;
const MAX_DURATION = 60_000;

export function isRecording(value: unknown, ids: Set<number>): value is Recording {
  if (!value || typeof value !== 'object') return false;

  const { enabled, primaryId, steps } = value as Partial<Recording>;

  return typeof enabled === 'boolean' && (!enabled || ids.size > 1)
    && typeof primaryId === 'number' && ids.has(primaryId) && validSteps(steps);
}

function validSteps(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > MAX_STEPS) return false;

  let duration = 0;

  return value.every(step => step && Number.isInteger(step.delay) && step.delay >= 0 && step.delay <= MAX_DELAY
    && (duration += step.delay) <= MAX_DURATION && isSyncAction(step.action));
}

export class Recorder {
  private readonly steps: Step[] = [];
  private duration = 0;
  private last = 0;
  private size = 0;

  append(action: SyncAction, time: number) {
    const delay = this.steps.length ? Math.min(MAX_DELAY, Math.round(time - this.last)) : 180;
    const step = { action, delay };
    this.duration += delay;
    this.size += JSON.stringify(step).length;
    if (this.steps.length >= MAX_STEPS || this.duration > MAX_DURATION || this.size > 160_000) return false;

    this.steps.push(step);
    this.last = time;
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
