import { CHECK_INPUT_SELECTOR, DISABLED_SELECTOR } from '../../common/dom';
import { dragScale, editableFrom, labelControlFor, resolveTarget } from './targets';

import type { FieldValue, SyncAction, SyncTarget, TextSelection } from '../../common/protocol';
import type { createFocusMirror } from './focus';
import type { createHoverMirror } from './styles';

type Editable = NonNullable<ReturnType<typeof editableFrom>>;
type HoverAction = Extract<SyncAction, { type: 'hover' }>;
type MouseAction = Extract<SyncAction, { type: 'click' | 'mouse' }>;
type ScrollAction = Extract<SyncAction, { type: 'scroll' }>;
type DragAction = Extract<SyncAction, { type: 'drag' }>;
type MousePoint = { clientX: number; clientY: number };

const MOUSE_OPTIONS = { bubbles: true, cancelable: true, composed: true };

function writeValue(element: Editable, value: FieldValue) {
  if (element instanceof HTMLSelectElement && Array.isArray(value)) {
    const selected = new Set(value);
    const options = Array.from(element.options);
    const available = new Set(options.filter(option => !option.disabled && !option.closest('optgroup:disabled')).map(option => option.value));
    if (value.some(item => !available.has(item)) || (!element.multiple && value.length > 1)) {
      throw new Error('下拉框有无法选中的值。');
    }
    if (element.multiple) {
      options.forEach((option) => {
        option.selected = selected.has(option.value);
      });
    } else {
      element.selectedIndex = options.findIndex(option => selected.has(option.value));
    }
    return;
  }
  if (element instanceof HTMLInputElement && element.matches(CHECK_INPUT_SELECTOR) && typeof value === 'boolean') {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')?.set?.call(element, value);
    return;
  }
  if (typeof value === 'string') {
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      if (element.readOnly) throw new Error('目标控件是只读的。');
      const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, value);
      return;
    }
    if (element.isContentEditable) {
      if (element.innerText !== value) element.innerText = value;
      return;
    }
  }
  throw new Error('同步的值与目标控件类型不匹配。');
}

function applyClick(element: Element, options: MouseEventInit) {
  const control = labelControlFor(element);
  if ((control ?? element).matches('input[type="file"]')) {
    throw new Error('文件选择器只能在预览中手动操作。');
  }
  if (control) {
    // 显式转发关联控件激活，避免原生焦点切换到跟随面板
    if (element.dispatchEvent(new Event('click', options))) control.click();
  } else {
    element.dispatchEvent(new MouseEvent('click', options));
  }
}

function restoreSelection(element: Element, selection: TextSelection) {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    if (element.selectionStart !== null) element.setSelectionRange(selection.start, selection.end, selection.direction);
  }
}

function mouseOptions(element: Element, action: MouseAction) {
  const bounds = element.getBoundingClientRect();
  return {
    ...MOUSE_OPTIONS,
    view: window,
    clientX: bounds.left + action.x * (bounds.width || 1),
    clientY: bounds.top + action.y * (bounds.height || 1),
    button: action.button,
    buttons: action.buttons,
    detail: action.detail,
  };
}

export function createMouseReplay() {
  let origin: (MousePoint & { element: Element; height: number; width: number }) | undefined;
  let lastPoint: MousePoint | undefined;

  return {
    apply(element: Element, action: Extract<MouseAction, { type: 'mouse' }>) {
      const options = mouseOptions(element, action);
      if (action.event === 'mousedown' && action.button === 0) {
        origin = { ...dragScale(element), element, clientX: options.clientX, clientY: options.clientY };
        lastPoint = undefined;
      }
      if (action.event === 'mouseup' && action.button === 0) {
        Object.assign(options, lastPoint);
        origin = undefined;
        lastPoint = undefined;
      }
      element.dispatchEvent(new MouseEvent(action.event, options));
    },
    drag(action: DragAction) {
      if (!origin) return;
      const target = origin.element.isConnected ? origin.element : document;
      lastPoint = {
        clientX: origin.clientX + action.x * origin.width,
        clientY: origin.clientY + action.y * origin.height,
      };
      target.dispatchEvent(new MouseEvent('mousemove', {
        ...MOUSE_OPTIONS,
        ...lastPoint,
        view: window,
        buttons: 1,
      }));
    },
    reset() {
      if (!origin) return;
      document.dispatchEvent(new MouseEvent('mouseup', { ...MOUSE_OPTIONS, ...(lastPoint ?? origin), view: window }));
      origin = undefined;
      lastPoint = undefined;
    },
  };
}

function hoverElement(root: Element, target: HoverAction['target']) {
  if (target === null) return null;
  if (target === 'background') return document.body;
  return resolveTarget(root, target) ?? null;
}

function hoverBoundary(element: Element | null, relatedTarget: Element | null) {
  const path: Element[] = [];
  for (let current = element; current && !current.contains(relatedTarget); current = current.parentElement) {
    path.push(current);
  }
  return path;
}

function applyHover(root: Element, action: HoverAction, mirrorHover: ReturnType<typeof createHoverMirror>) {
  const from = hoverElement(root, action.from);
  const target = hoverElement(root, action.target);
  mirrorHover(target);
  if (from === target) return;

  const leaving = hoverBoundary(from, target);
  const entering = hoverBoundary(target, from).reverse();
  const bounds = (action.from === null ? target : from)?.getBoundingClientRect();
  const position = bounds
    ? {
        clientX: bounds.left + action.x * (bounds.width || 1),
        clientY: bounds.top + action.y * (bounds.height || 1),
      }
    : {};
  const leave = { ...position, view: window, buttons: action.buttons, relatedTarget: target };
  const enter = { ...position, view: window, buttons: action.buttons, relatedTarget: from };
  // 原生监听器使用非冒泡的移入移出事件，React 通过冒泡事件合成对应的处理器
  from?.dispatchEvent(new MouseEvent('mouseout', { ...leave, ...MOUSE_OPTIONS }));
  for (const element of leaving) element.dispatchEvent(new MouseEvent('mouseleave', leave));
  target?.dispatchEvent(new MouseEvent('mouseover', { ...enter, ...MOUSE_OPTIONS }));
  for (const element of entering) element.dispatchEvent(new MouseEvent('mouseenter', enter));
}

async function findTarget(root: Element, target: SyncTarget, signal: AbortSignal) {
  if (target.anchor && target.anchor.count !== 1) throw new Error('存在同名目标，请设置唯一的 data-sync-id');
  const deadline = performance.now() + 2500;
  while (performance.now() < deadline) {
    signal.throwIfAborted();
    const element = resolveTarget(root, target);
    if (element) return element;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error('找不到对应元素');
}

function applyScroll(container: Window | Element, action: ScrollAction, signal: AbortSignal) {
  signal.throwIfAborted();
  container.scrollTo({ left: action.left, top: action.top, behavior: 'instant' });
  return new Promise<void>((resolve) => {
    // 在下一次操作前为原生滚动监听器预留渲染时机
    const frame = requestAnimationFrame(finish);
    const timeout = window.setTimeout(finish, 100);
    signal.addEventListener('abort', finish, { once: true });

    function finish() {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
      signal.removeEventListener('abort', finish);
      resolve();
    }
  });
}

export async function applyAction(
  root: Element,
  action: SyncAction,
  replay: {
    focus: ReturnType<typeof createFocusMirror>;
    hover: ReturnType<typeof createHoverMirror>;
    mouse: ReturnType<typeof createMouseReplay>;
  },
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  if (action.type === 'drag') {
    replay.mouse.drag(action);
    return;
  }
  if (action.type === 'hover') {
    applyHover(root, action, replay.hover);
    return;
  }
  if (action.type === 'scroll') {
    const container = action.target === 'viewport' ? window : await findTarget(root, action.target, signal);
    await applyScroll(container, action, signal);
    return;
  }
  const { target } = action;
  if (target === null) {
    replay.focus(null);
    return;
  }
  const element = target === 'background' ? document.body : await findTarget(root, target, signal);
  signal.throwIfAborted();
  if (action.type === 'mouse') {
    replay.mouse.apply(element, action);
    return;
  }
  if (action.type === 'escape') {
    element.dispatchEvent(new KeyboardEvent(action.event, { ...MOUSE_OPTIONS, key: 'Escape', code: 'Escape', view: window }));
    return;
  }
  if (target !== 'background' && element.closest(DISABLED_SELECTOR)) {
    throw new Error('目标已禁用');
  }

  if (action.type === 'focus') {
    replay.focus(element, action.visible);
    return;
  }
  if (action.type === 'click') {
    applyClick(element, mouseOptions(element, action));
    return;
  }
  if (action.type === 'selection') {
    restoreSelection(element, action.selection);
    return;
  }

  const field = editableFrom(element);
  if (!field) throw new Error('目标不可编辑');
  writeValue(field, action.value);
  if (action.type === 'input' && action.selection) restoreSelection(field, action.selection);
  const options = { bubbles: true, composed: true };
  const event = action.type === 'input'
    ? new InputEvent('input', { ...options, inputType: action.inputType, data: action.data })
    : new Event('change', options);
  field.dispatchEvent(event);
}
