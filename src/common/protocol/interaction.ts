import { STABLE_ANCHOR_FIELDS } from '../dom';
export const ANCHOR_FIELDS = [...STABLE_ANCHOR_FIELDS, 'id', 'label', 'name', 'placeholder', 'text'] as const;
export type AnchorField = (typeof ANCHOR_FIELDS)[number];

export interface ElementStep {
  count: number;
  index: number;
  tag: string;
}

export interface ElementAnchor extends ElementStep {
  by: AnchorField;
  value: string;
}

export interface SyncTarget {
  anchor?: ElementAnchor;
  path: ElementStep[];
  scope: 'demo' | 'portal';
}

export type FieldValue = string | boolean | string[];

type MouseTarget = SyncTarget | 'background';

export type SyncAction =
  | { target: MouseTarget; type: 'click' }
  | { event: 'mousedown' | 'mouseup'; target: MouseTarget; type: 'mouse' }
  | { buttons: number; from: MouseTarget | null; target: MouseTarget | null; type: 'hover'; x: number; y: number }
  | { data?: string | null; inputType?: string; target: SyncTarget; type: 'input'; value: FieldValue }
  | { target: SyncTarget; type: 'change'; value: FieldValue }
  | { target: SyncTarget | null; type: 'focus'; visible: boolean }
  | { left: number; target: SyncTarget | 'viewport'; top: number; type: 'scroll' };

export type SyncCommand =
  | { enabled: boolean; primary: boolean; type: 'sync' }
  | { action: SyncAction; id: number; type: 'apply' };

export type SyncEvent =
  | { type: 'ready' }
  | { action: SyncAction; type: 'action' }
  | { error: string; type: 'sync-error' }
  | { error?: string; id: number; type: 'result' };

function isElementStep(value: unknown): value is ElementStep {
  return Boolean(value && typeof value === 'object'
    && 'tag' in value && typeof value.tag === 'string' && /^[a-z][\w:-]{0,63}$/i.test(value.tag)
    && 'index' in value && typeof value.index === 'number' && Number.isSafeInteger(value.index) && value.index >= 0
    && 'count' in value && typeof value.count === 'number' && Number.isSafeInteger(value.count) && value.count > value.index);
}

function isElementAnchor(value: unknown): value is ElementAnchor {
  return isElementStep(value) && 'by' in value && ANCHOR_FIELDS.some(field => field === value.by)
    && 'value' in value && typeof value.value === 'string' && value.value.length > 0 && value.value.length <= 300;
}

function isTarget(value: unknown): value is SyncTarget {
  if (!value || typeof value !== 'object' || !('scope' in value) || (value.scope !== 'demo' && value.scope !== 'portal')) return false;
  if (!('path' in value) || !Array.isArray(value.path) || value.path.length > 64 || !value.path.every(isElementStep)) return false;
  return 'anchor' in value ? isElementAnchor(value.anchor) : value.path.length > 0;
}

function isMouseTarget(value: unknown): value is MouseTarget {
  return value === 'background' || isTarget(value);
}

function isFieldValue(value: unknown): value is FieldValue {
  if (typeof value === 'boolean') return true;
  if (typeof value === 'string') return value.length <= 20_000;
  return Array.isArray(value) && value.length <= 1000
    && value.every(item => typeof item === 'string') && value.join('').length <= 20_000;
}

export function isSyncAction(value: unknown): value is SyncAction {
  if (!value || typeof value !== 'object' || !('target' in value) || !('type' in value)) return false;
  if (value.type === 'focus') {
    return (value.target === null || isTarget(value.target)) && 'visible' in value && typeof value.visible === 'boolean';
  }
  if (value.type === 'scroll') {
    return (value.target === 'viewport' || isTarget(value.target))
      && 'left' in value && Number.isFinite(value.left) && 'top' in value && Number.isFinite(value.top);
  }
  if (value.type === 'click' || value.type === 'mouse') {
    return isMouseTarget(value.target) && (value.type === 'click'
      || ('event' in value && (value.event === 'mousedown' || value.event === 'mouseup')));
  }
  if (value.type === 'hover') {
    return (value.target === null || isMouseTarget(value.target))
      && 'from' in value && (value.from === null || isMouseTarget(value.from))
      && 'buttons' in value && typeof value.buttons === 'number' && Number.isInteger(value.buttons)
      && value.buttons >= 0 && value.buttons <= 31
      && 'x' in value && Number.isFinite(value.x) && 'y' in value && Number.isFinite(value.y);
  }
  if (!isTarget(value.target)) return false;
  if (!('value' in value) || !isFieldValue(value.value)) return false;
  if (value.type === 'change') return true;
  return value.type === 'input'
    && (!('inputType' in value) || (typeof value.inputType === 'string' && value.inputType.length <= 64))
    && (!('data' in value) || value.data === null || (typeof value.data === 'string' && value.data.length <= 20_000));
}

export function isSyncCommand(value: unknown): value is SyncCommand {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;
  if (value.type === 'sync') {
    return 'enabled' in value && typeof value.enabled === 'boolean' && 'primary' in value && typeof value.primary === 'boolean';
  }
  return value.type === 'apply' && 'id' in value && Number.isSafeInteger(value.id)
    && 'action' in value && isSyncAction(value.action);
}

export function isSyncEvent(value: unknown): value is SyncEvent {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;
  if (value.type === 'ready') return true;
  if (value.type === 'action') return 'action' in value && isSyncAction(value.action);
  if (value.type === 'sync-error') return 'error' in value && typeof value.error === 'string' && value.error.length <= 500;
  return value.type === 'result' && 'id' in value && Number.isSafeInteger(value.id)
    && (!('error' in value) || (typeof value.error === 'string' && value.error.length <= 500));
}
