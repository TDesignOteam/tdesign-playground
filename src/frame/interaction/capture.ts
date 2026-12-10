import { CHECK_INPUT_SELECTOR } from '../../common/dom';
import { isSyncAction, MOUSE_EVENTS } from '../../common/protocol';
import { captureTarget, dragScale, editableFrom, labelControlFor } from './targets';

import type { FieldValue, SyncAction, SyncEvent, TextSelection } from '../../common/protocol';
import type { createFocusMirror } from './focus';

type Editable = NonNullable<ReturnType<typeof editableFrom>>;
type ScrollAction = Extract<SyncAction, { type: 'scroll' }>;
type DragAction = Extract<SyncAction, { type: 'drag' }>;
type DragOrigin = { height: number; moved: boolean; width: number; x: number; y: number };

const EVENTS = [...MOUSE_EVENTS, 'click', 'input', 'change', 'compositionend'] as const;
const HOVER_EVENTS = ['mouseover', 'mouseout'] as const;
const KEY_EVENTS = ['keydown', 'keyup'] as const;
const SELECTION_EVENTS = ['select', 'selectionchange'] as const;
const SCROLL_INTERVAL_MS = 60;

function getFieldValue(element: Editable): FieldValue {
  if (element instanceof HTMLSelectElement) return Array.from(element.selectedOptions, option => option.value);
  if (element instanceof HTMLInputElement && element.matches(CHECK_INPUT_SELECTOR)) return element.checked;
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) return element.value;
  return element.innerText;
}

function getSelection(element: Element): TextSelection | undefined {
  if (!(element instanceof HTMLInputElement) && !(element instanceof HTMLTextAreaElement)) return;
  const { selectionStart, selectionEnd, selectionDirection } = element;
  if (selectionStart === null || selectionEnd === null) return;
  return { start: selectionStart, end: selectionEnd, direction: selectionDirection ?? 'none' };
}

function mousePosition(element: Element, event: MouseEvent) {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: (event.clientX - left) / (width || 1), y: (event.clientY - top) / (height || 1) };
}

function mouseTarget(root: Element, candidate: EventTarget | null, hover = false) {
  if (!(candidate instanceof Element)) return null;
  if (candidate === root || candidate === document.body || candidate === document.documentElement) return 'background' as const;

  // 浮层内容可能因面板而异，根节点外的悬停定位跳过文本锚点
  return captureTarget(root, candidate, { anchorText: !hover || root.contains(candidate) }) ?? null;
}

export function captureInteractions(
  root: HTMLElement,
  send: (event: SyncEvent) => void,
  mirrorFocus: ReturnType<typeof createFocusMirror>,
) {
  let enabled = false;
  let lastInput: string | undefined;
  let labelControl: HTMLElement | null = null;
  let checkedByClick: HTMLInputElement | undefined;
  let clickTimer: number | undefined;
  let scrollTimer: number | undefined;
  let dragOrigin: DragOrigin | undefined;
  let dragFrame = 0;
  let pendingDrag: DragAction | undefined;
  let lastSelection: { field: Element; key: string } | undefined;
  let hasCapturedFocus = false;
  const pendingScroll = new Map<Element | Document, ScrollAction>();

  function clearClick() {
    labelControl = null;
    checkedByClick = undefined;
  }

  function resetScroll() {
    window.clearTimeout(scrollTimer);
    scrollTimer = undefined;
    pendingScroll.clear();
  }

  function flushScroll() {
    for (const action of pendingScroll.values()) send({ type: 'action', action });
    resetScroll();
  }

  function flushDrag() {
    cancelAnimationFrame(dragFrame);
    dragFrame = 0;
    if (pendingDrag) send({ type: 'action', action: pendingDrag });
    pendingDrag = undefined;
  }

  function dragPosition(event: MouseEvent, origin: DragOrigin): DragAction {
    return { type: 'drag', x: (event.clientX - origin.x) / origin.width, y: (event.clientY - origin.y) / origin.height };
  }

  function captureDrag(event: MouseEvent) {
    if (!enabled || !event.isTrusted || !dragOrigin || !(event.buttons & 1)) return;
    dragOrigin.moved = true;
    pendingDrag = dragPosition(event, dragOrigin);
    dragFrame ||= requestAnimationFrame(flushDrag);
  }

  function captureEscape(event: KeyboardEvent) {
    if (!enabled || !event.isTrusted || event.isComposing || event.key !== 'Escape') return;
    const target = mouseTarget(root, event.target) ?? 'background';
    const action: SyncAction = { type: 'escape', event: event.type === 'keydown' ? 'keydown' : 'keyup', target };
    if (!isSyncAction(action)) return;
    flushScroll();
    send({ type: 'action', action });
  }

  function captureSelection(event: Event) {
    if (!enabled || !event.isTrusted) return;
    const candidate = event.target instanceof Element ? event.target : document.activeElement;
    const field = candidate && editableFrom(candidate);
    if (!field) return;
    const selection = getSelection(field);
    if (!selection) return;
    const key = JSON.stringify(selection);
    if (lastSelection?.field === field && lastSelection.key === key) return;
    const target = captureTarget(root, field);
    if (!target) return;
    const action: SyncAction = { type: 'selection', selection, target };
    if (!isSyncAction(action)) return;
    lastSelection = { field, key };
    send({ type: 'action', action });
  }

  function syncError(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    send({ type: 'sync-error', error: message.slice(0, 500) });
  }

  function captureFocus(event: FocusEvent) {
    if (!event.isTrusted) return;
    if (!enabled) {
      if (event.type === 'focusin') mirrorFocus(null);
      return;
    }
    try {
      const candidate = event.type === 'focusin' ? event.target : event.relatedTarget;
      const target = candidate instanceof Element ? captureTarget(root, candidate) : undefined;
      if (event.type === 'focusout' && target) return;
      if (!target && !hasCapturedFocus) return;
      const action: SyncAction = {
        type: 'focus',
        target: target ?? null,
        visible: Boolean(target && candidate instanceof Element && candidate.matches(':focus-visible')),
      };
      if (!isSyncAction(action)) throw new Error('焦点目标超出长度限制。');
      flushScroll();
      hasCapturedFocus = Boolean(target);
      send({ type: 'action', action });
    } catch (error) {
      syncError(error);
    }
  }

  function captureScroll(event: Event) {
    if (!event.isTrusted) return;
    if (!enabled) return;
    const container = event.target;
    if (!(container instanceof Document) && !(container instanceof Element)) return;
    try {
      let action: ScrollAction;
      if (container instanceof Document || container === document.scrollingElement) {
        action = { type: 'scroll', target: 'viewport', left: window.scrollX, top: window.scrollY };
      } else {
        const target = pendingScroll.get(container)?.target ?? captureTarget(root, container);
        if (!target || target === 'viewport') return;
        action = { type: 'scroll', target, left: container.scrollLeft, top: container.scrollTop };
      }
      if (!isSyncAction(action)) throw new Error('滚动目标超出长度限制。');
      const source = action.target === 'viewport' ? document : container;
      pendingScroll.delete(source);
      pendingScroll.set(source, action);
      scrollTimer ??= window.setTimeout(flushScroll, SCROLL_INTERVAL_MS);
    } catch (error) {
      syncError(error);
    }
  }

  function captureHover(event: MouseEvent) {
    if (!enabled || !event.isTrusted || !(event.target instanceof Element)) return;
    const entering = event.type === 'mouseover';

    // 文档内的移入和移出成对触发，只记录移出。来自文档外的移入单独记录
    if (entering && event.relatedTarget instanceof Element) return;
    try {
      const previous = entering ? null : event.target;
      const next = entering ? event.target : event.relatedTarget;
      const from = mouseTarget(root, previous, true);
      const target = mouseTarget(root, next, true);
      const reference = from ? previous : next;
      if (from === target || !(reference instanceof Element)) return;

      // 按事件元素的尺寸记录相对坐标，保留鼠标离开元素的方向
      const action: SyncAction = {
        type: 'hover',
        from,
        target,
        buttons: event.buttons,
        ...mousePosition(reference, event),
      };
      if (!isSyncAction(action)) return;
      flushScroll();
      send({ type: 'action', action });
    } catch (error) {
      syncError(error);
    }
  }

  function captureEvent(event: Event) {
    if (!enabled || !event.isTrusted || !(event.target instanceof Element)) return;
    try {
      const element = event.target;
      let action: SyncAction;
      const mouseEvent = MOUSE_EVENTS.find(name => name === event.type);
      if (event instanceof MouseEvent && (mouseEvent || event.type === 'click')) {
        if (event.type === 'click') {
          // 原生 label 激活可能再次触发关联控件的 click 事件
          if (element === labelControl) return;
          labelControl = labelControlFor(element);
          const control = labelControl ?? element;
          if (control.matches('input[type="file"]')) return;
          if (control instanceof HTMLInputElement && control.matches(CHECK_INPUT_SELECTOR)) checkedByClick = control;
          window.clearTimeout(clickTimer);
          clickTimer = window.setTimeout(clearClick, 0);
        }

        if (event.type === 'mouseup' && event.button === 0) {
          if (dragOrigin?.moved) pendingDrag = dragPosition(event, dragOrigin);
          flushDrag();
          dragOrigin = undefined;
        }
        const target = mouseTarget(root, element);
        if (!target) return;
        if (event.type === 'mousedown' && event.button === 0) {
          dragOrigin = { ...dragScale(element), x: event.clientX, y: event.clientY, moved: false };
        }
        const details = { ...mousePosition(element, event), button: event.button, buttons: event.buttons, detail: event.detail, target };
        action = mouseEvent ? { ...details, type: 'mouse', event: mouseEvent } : { ...details, type: 'click' };
      } else {
        if (event instanceof InputEvent && event.isComposing) return;
        const field = editableFrom(element);
        if (!field || field === checkedByClick) return;
        const target = captureTarget(root, field);
        if (!target) return;
        const value = getFieldValue(field);
        if (event.type === 'change') action = { type: 'change', target, value };
        else {
          const selection = getSelection(field);
          const input = event instanceof InputEvent ? { inputType: event.inputType, data: event.data } : {};
          action = { type: 'input', target, value, ...input, ...(selection && { selection }) };
          if (selection) lastSelection = { field, key: JSON.stringify(selection) };
        }
      }
      if (!isSyncAction(action)) throw new Error('操作目标或输入值超出长度限制。');
      if (action.type === 'input') {
        const key = JSON.stringify([action.target, action.value, action.selection]);
        if (lastInput === key) return;
        lastInput = key;
      } else {
        lastInput = undefined;
      }
      flushScroll();
      send({ type: 'action', action });
    } catch (error) {
      syncError(error);
    }
  }

  for (const name of EVENTS) document.addEventListener(name, captureEvent, true);
  for (const name of HOVER_EVENTS) document.addEventListener(name, captureHover, true);
  for (const name of KEY_EVENTS) document.addEventListener(name, captureEscape, true);
  for (const name of SELECTION_EVENTS) document.addEventListener(name, captureSelection, true);
  document.addEventListener('mousemove', captureDrag, true);
  document.addEventListener('focusin', captureFocus, true);
  document.addEventListener('focusout', captureFocus, true);
  document.addEventListener('scroll', captureScroll, true);

  function reset() {
    resetScroll();
    pendingDrag = undefined;
    flushDrag();
    dragOrigin = undefined;
    lastSelection = undefined;
    hasCapturedFocus = false;
    lastInput = undefined;
    window.clearTimeout(clickTimer);
    clearClick();
    mirrorFocus(null);
  }

  return {
    configure(capturing: boolean) {
      enabled = capturing;
      reset();
    },
    dispose() {
      reset();
      for (const name of EVENTS) document.removeEventListener(name, captureEvent, true);
      for (const name of HOVER_EVENTS) document.removeEventListener(name, captureHover, true);
      for (const name of KEY_EVENTS) document.removeEventListener(name, captureEscape, true);
      for (const name of SELECTION_EVENTS) document.removeEventListener(name, captureSelection, true);
      document.removeEventListener('mousemove', captureDrag, true);
      document.removeEventListener('focusin', captureFocus, true);
      document.removeEventListener('focusout', captureFocus, true);
      document.removeEventListener('scroll', captureScroll, true);
    },
  };
}
