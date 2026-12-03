import { CHECK_INPUT_SELECTOR, DISABLED_SELECTOR } from '../../common/dom';
import { editableFrom, labelControlFor, resolveTarget } from './targets';

import type { FieldValue, SyncAction, SyncTarget } from '../../common/protocol';
import type { createFocusMirror } from './focus';

type Editable = NonNullable<ReturnType<typeof editableFrom>>;
type ScrollAction = Extract<SyncAction, { type: 'scroll' }>;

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

function applyClick(element: Element) {
  const control = labelControlFor(element);
  if ((control ?? element).matches('input[type="file"]')) {
    throw new Error('文件选择器只能在预览中手动操作。');
  }
  const options = { bubbles: true, cancelable: true, composed: true };
  if (control) {
    // 显式转发关联控件激活，避免原生焦点切换到跟随面板
    if (element.dispatchEvent(new Event('click', options))) control.click();
  } else if (element instanceof HTMLElement) {
    element.click();
  } else {
    element.dispatchEvent(new MouseEvent('click', { ...options, view: window }));
  }
}

async function findTarget(root: Element, target: SyncTarget, signal: AbortSignal) {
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
  mirrorFocus: ReturnType<typeof createFocusMirror>,
  signal: AbortSignal,
) {
  if (action.type === 'scroll') {
    const container = action.target === 'viewport' ? window : await findTarget(root, action.target, signal);
    await applyScroll(container, action, signal);
    return;
  }
  const { target } = action;
  if (target === null) {
    mirrorFocus(null);
    return;
  }
  const element = target === 'background' ? document.body : await findTarget(root, target, signal);
  signal.throwIfAborted();
  if (action.type === 'mouse') {
    element.dispatchEvent(new MouseEvent(action.event, {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      buttons: action.event === 'mousedown' ? 1 : 0,
    }));
    return;
  }
  if (target !== 'background' && element.closest(DISABLED_SELECTOR)) {
    throw new Error('目标已禁用');
  }

  if (action.type === 'focus') {
    mirrorFocus(element, action.visible);
    return;
  }
  if (action.type === 'click') {
    applyClick(element);
    return;
  }

  const field = editableFrom(element);
  if (!field) throw new Error('目标不可编辑');
  writeValue(field, action.value);
  const options = { bubbles: true, composed: true };
  const event = action.type === 'input'
    ? new InputEvent('input', { ...options, inputType: action.inputType, data: action.data })
    : new Event('change', options);
  field.dispatchEvent(event);
}
