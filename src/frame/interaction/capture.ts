import { CHECK_INPUT_SELECTOR } from '../../common/dom';
import { isSyncAction } from '../../common/protocol';
import { captureTarget, editableFrom, labelControlFor } from './targets';

import type { FieldValue, SyncAction, SyncEvent } from '../../common/protocol';
import type { createFocusMirror } from './focus';

type Editable = NonNullable<ReturnType<typeof editableFrom>>;
type ScrollAction = Extract<SyncAction, { type: 'scroll' }>;

const EVENTS = ['mousedown', 'mouseup', 'click', 'input', 'change', 'compositionend'] as const;
const HOVER_EVENTS = ['mouseover', 'mouseout'] as const;
const SCROLL_INTERVAL_MS = 60;

function getFieldValue(element: Editable): FieldValue {
  if (element instanceof HTMLSelectElement) return Array.from(element.selectedOptions, option => option.value);
  if (element instanceof HTMLInputElement && element.matches(CHECK_INPUT_SELECTOR)) return element.checked;
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) return element.value;
  return element.innerText;
}

function hoverTarget(root: Element, candidate: EventTarget | null) {
  if (!(candidate instanceof Element)) return null;
  if (candidate === root || candidate === document.body || candidate === document.documentElement) return 'background';

  // 浮层文本可随版本变化，悬停时使用稳定锚点和元素路径定位
  return captureTarget(root, candidate, { anchorText: root.contains(candidate) }) ?? null;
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
      const from = hoverTarget(root, previous);
      const target = hoverTarget(root, next);
      const reference = from ? previous : next;
      if (from === target || !(reference instanceof Element)) return;

      // 按事件元素的尺寸记录相对坐标，保留鼠标离开元素的方向
      const { left, top, width, height } = reference.getBoundingClientRect();
      const action: SyncAction = {
        type: 'hover',
        from,
        target,
        buttons: event.buttons,
        x: (event.clientX - left) / (width || 1),
        y: (event.clientY - top) / (height || 1),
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
      if (event.type === 'mousedown' || event.type === 'mouseup' || event.type === 'click') {
        if (event.type === 'click') {
          // 原生 label 激活可能再次触发关联控件的 click 事件
          if (element === labelControl) return;
          labelControl = labelControlFor(element);
          const control = labelControl ?? element;
          if (control.matches('input[type="file"]')) return;
          if (control instanceof HTMLInputElement && control.matches(CHECK_INPUT_SELECTOR)) checkedByClick = control;
          window.clearTimeout(clickTimer);
          clickTimer = window.setTimeout(clearClick, 0);
        } else if (!(event instanceof MouseEvent) || event.button !== 0) {
          return;
        }

        const isBackground = element === root || element === document.body || element === document.documentElement;
        const target = isBackground ? 'background' : captureTarget(root, element);
        if (!target) return;
        action = event.type === 'click' ? { type: 'click', target } : { type: 'mouse', event: event.type, target };
      } else {
        if (event instanceof InputEvent && event.isComposing) return;
        const field = editableFrom(element);
        if (!field || field === checkedByClick) return;
        const target = captureTarget(root, field);
        if (!target) return;
        const value = getFieldValue(field);
        if (event.type === 'change') action = { type: 'change', target, value };
        else if (event instanceof InputEvent) action = { type: 'input', target, value, inputType: event.inputType, data: event.data };
        else action = { type: 'input', target, value };
      }
      if (!isSyncAction(action)) throw new Error('操作目标或输入值超出长度限制。');
      if (action.type === 'input') {
        const key = JSON.stringify([action.target, action.value]);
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
  document.addEventListener('focusin', captureFocus, true);
  document.addEventListener('focusout', captureFocus, true);
  document.addEventListener('scroll', captureScroll, true);

  return {
    configure(capturing: boolean) {
      enabled = capturing;
      resetScroll();
      hasCapturedFocus = false;
      lastInput = undefined;
      window.clearTimeout(clickTimer);
      clearClick();
      mirrorFocus(null);
    },
    dispose() {
      resetScroll();
      window.clearTimeout(clickTimer);
      for (const name of EVENTS) document.removeEventListener(name, captureEvent, true);
      for (const name of HOVER_EVENTS) document.removeEventListener(name, captureHover, true);
      document.removeEventListener('focusin', captureFocus, true);
      document.removeEventListener('focusout', captureFocus, true);
      document.removeEventListener('scroll', captureScroll, true);
      mirrorFocus(null);
    },
  };
}
