import { SYNC_ID_ATTRIBUTE } from '@playground/common/dom';

export const MOUSE_EVENTS = ['mousedown', 'mouseup', 'contextmenu', 'dblclick'] as const;

const NAVIGATION_KEYS = ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'End', 'Enter', 'Escape', 'Home', 'PageDown', 'PageUp'] as const;

// 悬停元素或视口的相对坐标量化成整数，轨迹不派发鼠标移动事件，仅在复合控件内更新悬停目标
export const POINTER_SCALE = 4096;
export const POINTER_INTERVAL = 50;

const ANCHOR_FIELDS = [SYNC_ID_ATTRIBUTE, 'id', 'label', 'name', 'placeholder', 'text'] as const;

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
export type ViewportScrollLeft = number | 'start' | 'end' | null;

type MouseTarget = SyncTarget | 'background';

export interface Point {
  x: number;
  y: number;
}

/**
 * 拖动开始时指针在定位容器内的偏移和对应轴的长度
 */
export interface DragAxis {
  offset: number;
  size: number;
}

export interface DragBounds {
  x: DragAxis | null;
  y: DragAxis | null;
}

interface MouseDetails extends Point {
  button: number;
  buttons: number;
  detail: number;
}

export interface TextSelection {
  direction: 'forward' | 'backward' | 'none';
  end: number;
  start: number;
}

interface ClickAction extends MouseDetails {
  target: MouseTarget;
  type: 'click';
}

interface MouseAction extends MouseDetails {
  drag?: DragBounds;
  event: (typeof MOUSE_EVENTS)[number];
  target: MouseTarget;
  type: 'mouse';
}

export interface DragAction extends Point {
  type: 'drag';
}

interface HoverAction extends Point {
  buttons: number;
  from: MouseTarget | null;
  target: MouseTarget | null;
  type: 'hover';
}

interface KeyAction {
  code: string;
  event: 'keydown' | 'keyup';
  isComposing?: boolean;
  key: (typeof NAVIGATION_KEYS)[number] | 'Process';
  repeat: boolean;
  shiftKey: boolean;
  target: MouseTarget;
  type: 'key';
}

type CompositionAction = {
  data: string;
  target: SyncTarget;
  type: 'composition';
} & (
  | { event: 'compositionstart' | 'compositionupdate' }
  | {
    event: 'compositionend';
    selection?: TextSelection;
    value: string;
  }
);

interface InputAction {
  data?: string | null;
  inputType?: string;
  isComposing?: boolean;
  selection?: TextSelection;
  target: SyncTarget;
  type: 'input';
  value: FieldValue;
}

interface ChangeAction {
  target: SyncTarget;
  type: 'change';
  value: FieldValue;
}

export interface FileAction {
  files: FileList;
  target: SyncTarget;
  type: 'files';
}

interface SelectionAction {
  selection: TextSelection;
  target: SyncTarget;
  type: 'selection';
}

interface FocusAction {
  target: SyncTarget | null;
  type: 'focus';
  visible: boolean;
}

interface ViewportScrollAction {
  left: ViewportScrollLeft;
  target: 'viewport';
  top: number;
  type: 'scroll';
}

interface ElementScrollAction {
  left: number;
  target: SyncTarget;
  top: number;
  type: 'scroll';
}

export type SyncAction =
  | ChangeAction
  | ClickAction
  | CompositionAction
  | DragAction
  | ElementScrollAction
  | FileAction
  | FocusAction
  | HoverAction
  | InputAction
  | KeyAction
  | MouseAction
  | SelectionAction
  | ViewportScrollAction;

interface PointerMessage extends Point {
  type: 'pointer';
}

export type PlaybackState = 'playing' | 'completed' | 'idle';

interface SyncStateCommand {
  enabled: boolean;
  playback: PlaybackState;
  primary: boolean;
  type: 'sync';
}

export interface ApplyCommand {
  action: SyncAction;
  id: number;
  type: 'apply';
}

export type SyncCommand =
  | {
    id: number;
    type: 'flush';
  }
  | ApplyCommand
  | PointerMessage
  | SyncStateCommand;

interface ReadyEvent {
  type: 'ready';
}

interface ActionEvent {
  action: SyncAction;
  type: 'action';
}

interface SyncErrorEvent {
  error: Error;
  event: string;
  type: 'sync-error';
}

interface ResultEvent {
  error?: Error;
  id: number;
  type: 'result';
}

export type SyncEvent =
  | {
    id: number;
    type: 'flushed';
  }
  | ActionEvent
  | PointerMessage
  | ReadyEvent
  | ResultEvent
  | SyncErrorEvent;

export function isNavigationKey(key: unknown, code: string, isComposing: boolean): key is KeyAction['key'] {
  // 输入法接管按键时只记录导航键，普通字符由组字和输入事件还原
  if (key === 'Process') {
    return isComposing && (code === 'NumpadEnter' || NAVIGATION_KEYS.some(name => name === code));
  }
  return NAVIGATION_KEYS.some(name => name === key);
}

export function isPointerCoordinate(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= POINTER_SCALE;
}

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

export function isSyncTarget(value: unknown): value is SyncTarget {
  if (!value || typeof value !== 'object' || !('scope' in value) || (value.scope !== 'demo' && value.scope !== 'portal')) {
    return false;
  }

  if (!('path' in value) || !Array.isArray(value.path) || value.path.length > 64 || !Array.from(value.path).every(isElementStep)) {
    return false;
  }
  return 'anchor' in value ? isElementAnchor(value.anchor) : value.path.length > 0;
}

function isMouseTarget(value: unknown): value is MouseTarget {
  return value === 'background' || isSyncTarget(value);
}

function isFieldValue(value: unknown): value is FieldValue {
  if (typeof value === 'boolean') return true;
  if (typeof value === 'string') return value.length <= 20_000;
  if (!Array.isArray(value) || value.length > 1000) return false;

  let length = 0;

  for (const item of value) {
    if (typeof item !== 'string' || (length += item.length) > 20_000) return false;
  }
  return true;
}

function hasPoint(value: object): value is Point {
  return 'x' in value && Number.isFinite(value.x) && 'y' in value && Number.isFinite(value.y);
}

function isDragAxis(value: unknown) {
  if (value === null) return true;
  return Boolean(value && typeof value === 'object' && 'offset' in value && Number.isFinite(value.offset)
    && 'size' in value && typeof value.size === 'number' && Number.isFinite(value.size) && value.size > 0);
}

function isDragBounds(value: unknown) {
  return Boolean(value && typeof value === 'object'
    && 'x' in value && isDragAxis(value.x) && 'y' in value && isDragAxis(value.y));
}

function isSelection(value: unknown): value is TextSelection {
  if (!value || typeof value !== 'object') return false;
  return 'start' in value && typeof value.start === 'number' && Number.isSafeInteger(value.start) && value.start >= 0
    && 'end' in value && typeof value.end === 'number' && Number.isSafeInteger(value.end) && value.end >= value.start
    && 'direction' in value && (value.direction === 'forward' || value.direction === 'backward' || value.direction === 'none');
}

export function isSyncAction(value: unknown): value is SyncAction {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;
  if (value.type === 'drag') return hasPoint(value);
  if (!('target' in value)) return false;

  switch (value.type) {
    case 'files': {
      return isSyncTarget(value.target) && 'files' in value && typeof FileList !== 'undefined' && value.files instanceof FileList;
    }

    case 'focus': {
      return (value.target === null || isSyncTarget(value.target)) && 'visible' in value && typeof value.visible === 'boolean';
    }

    case 'scroll': {
      if (!('left' in value) || !('top' in value) || !Number.isFinite(value.top)) return false;

      if (value.target === 'viewport') {
        return Number.isFinite(value.left) || value.left === 'start' || value.left === 'end' || value.left === null;
      }
      return isSyncTarget(value.target) && Number.isFinite(value.left);
    }

    case 'click':
    case 'mouse': {
      if ('drag' in value && !isDragBounds(value.drag)) return false;
      return isMouseTarget(value.target) && hasPoint(value)
        && 'button' in value && Number.isInteger(value.button)
        && 'buttons' in value && Number.isInteger(value.buttons)
        && 'detail' in value && Number.isInteger(value.detail)
        && (value.type === 'click' || ('event' in value && MOUSE_EVENTS.some(event => event === value.event)));
    }

    case 'composition': {
      if (!isSyncTarget(value.target) || !('event' in value)
        || !('data' in value) || typeof value.data !== 'string' || value.data.length > 20_000) return false;

      if (value.event === 'compositionend') {
        return 'value' in value && typeof value.value === 'string' && isFieldValue(value.value)
          && (!('selection' in value) || isSelection(value.selection));
      }
      return value.event === 'compositionstart' || value.event === 'compositionupdate';
    }

    case 'key': {
      return isMouseTarget(value.target) && 'event' in value && (value.event === 'keydown' || value.event === 'keyup')
        && (!('isComposing' in value) || typeof value.isComposing === 'boolean')
        && 'code' in value && typeof value.code === 'string' && value.code.length <= 32
        && 'key' in value && isNavigationKey(value.key, value.code, 'isComposing' in value && value.isComposing === true)
        && 'repeat' in value && typeof value.repeat === 'boolean'
        && 'shiftKey' in value && typeof value.shiftKey === 'boolean';
    }

    case 'hover': {
      return (value.target === null || isMouseTarget(value.target))
        && 'from' in value && (value.from === null || isMouseTarget(value.from))
        && 'buttons' in value && typeof value.buttons === 'number' && Number.isInteger(value.buttons)
        && value.buttons >= 0 && value.buttons <= 31
        && hasPoint(value);
    }

    case 'selection': {
      return isSyncTarget(value.target) && 'selection' in value && isSelection(value.selection);
    }

    case 'change':
    case 'input': {
      if (!isSyncTarget(value.target) || !('value' in value) || !isFieldValue(value.value)) {
        return false;
      }

      if (value.type === 'change') return true;
      return (!('selection' in value) || isSelection(value.selection))
        && (!('isComposing' in value) || typeof value.isComposing === 'boolean')
        && (!('inputType' in value) || (typeof value.inputType === 'string' && value.inputType.length <= 64))
        && (!('data' in value) || value.data === null || (typeof value.data === 'string' && value.data.length <= 20_000));
    }

    default: {
      return false;
    }
  }
}

export function isSyncCommand(value: unknown): value is SyncCommand {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;
  if (value.type === 'pointer') return isSyncEvent(value);
  if (value.type === 'flush') return 'id' in value && Number.isSafeInteger(value.id);

  if (value.type === 'sync') {
    return 'playback' in value && (value.playback === 'playing' || value.playback === 'completed' || value.playback === 'idle')
      && 'enabled' in value && typeof value.enabled === 'boolean' && 'primary' in value && typeof value.primary === 'boolean';
  }
  return value.type === 'apply' && 'id' in value && Number.isSafeInteger(value.id)
    && 'action' in value && isSyncAction(value.action);
}

export function isSyncEvent(value: unknown): value is SyncEvent {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;

  switch (value.type) {
    case 'pointer': {
      return 'x' in value && 'y' in value && isPointerCoordinate(value.x) && isPointerCoordinate(value.y);
    }

    case 'flushed': {
      return 'id' in value && Number.isSafeInteger(value.id);
    }

    case 'ready': {
      return true;
    }

    case 'action': {
      return 'action' in value && isSyncAction(value.action);
    }

    case 'sync-error': {
      return 'error' in value && value.error instanceof Error && 'event' in value && typeof value.event === 'string' && value.event.length <= 64;
    }

    case 'result': {
      return 'id' in value && Number.isSafeInteger(value.id)
        && (!('error' in value) || value.error instanceof Error);
    }

    default: {
      return false;
    }
  }
}
