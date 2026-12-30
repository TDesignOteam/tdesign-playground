import { CHECK_INPUT_SELECTOR } from '@playground/common/dom';
import { isNavigationKey, isSyncAction, MOUSE_EVENTS, POINTER_SCALE } from '@playground/common/protocol';
import { canvasOffset, viewportScrollEnd } from '@playground/iframe/modules/canvas';

import { toSyncError } from './error';
import { editableFrom, getDragBounds, labelControlFor } from './targets';

import type { DragBounds, FieldValue, SyncAction, SyncEvent, TextSelection, ViewportScrollLeft } from '@playground/common/protocol';
import type { FocusMirror } from './focus';
import type { InteractionTargets } from './targets';

type Editable = NonNullable<ReturnType<typeof editableFrom>>;
type ScrollAction = Extract<SyncAction, { type: 'scroll' }>;
type DragAction = Extract<SyncAction, { type: 'drag' }>;
type DragOrigin = {
  moved: boolean;
  x: number;
  y: number;
};

const EVENTS = [...MOUSE_EVENTS, 'click', 'input', 'change', 'compositionstart', 'compositionupdate', 'compositionend'] as const;
const HOVER_EVENTS = ['mouseover', 'mouseout'] as const;
const KEY_EVENTS = ['keydown', 'keyup'] as const;
const SELECTION_EVENTS = ['select', 'selectionchange'] as const;
const SCROLL_INTERVAL_MS = 60;

function pointerCoordinate(offset: number, size: number) {
  return Math.round(Math.max(0, Math.min(1, offset / size)) * POINTER_SCALE);
}

export class InteractionCapture {
  private readonly listeners = new AbortController();
  private readonly pendingScroll = new Map<Element | Document, ScrollAction>();

  private checkedByClick: HTMLInputElement | undefined;
  private clickTimer: ReturnType<typeof setTimeout> | undefined;
  private composing: Element | undefined;
  private dragFrame = 0;
  private dragOrigin: DragOrigin | undefined;
  private enabled = false;
  private hasCapturedFocus = false;
  private labelControl: HTMLElement | null = null;
  private lastDrag?: DragAction;
  private lastInput: string | undefined;
  private lastPointer?: {
    x: number;
    y: number;
  };

  private lastSelection: {
    field: Element;
    key: string;
  } | undefined;

  private pendingDrag: DragAction | undefined;
  private pendingPointer?: {
    x: number;
    y: number;
  };

  private pointerFrame = 0;
  private pointerTarget: Element | null = null;
  private scrollTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly targets: InteractionTargets,
    private readonly canvas: HTMLElement,
    private readonly send: (event: SyncEvent) => void,
    private readonly focus: FocusMirror,
  ) {
    const options = {
      capture: true,
      signal: this.listeners.signal,
    };

    for (const name of EVENTS) {
      document.addEventListener(name, this.captureEvent, options);
    }

    for (const name of HOVER_EVENTS) {
      document.addEventListener(name, this.captureHover, options);
    }

    for (const name of KEY_EVENTS) {
      document.addEventListener(name, this.captureKey, options);
    }

    for (const name of SELECTION_EVENTS) {
      document.addEventListener(name, this.captureSelection, options);
    }

    document.addEventListener('mousemove', this.captureMove, options);
    document.addEventListener('focusin', this.captureFocus, options);
    document.addEventListener('focusout', this.captureFocus, options);
    document.addEventListener('scroll', this.captureScroll, options);
  }

  configure(capturing: boolean) {
    this.enabled = capturing;
    this.reset();
  }

  dispose() {
    this.listeners.abort();
    this.reset();
  }

  private readonly captureEvent = (event: Event) => {
    if (!this.enabled || !(event.target instanceof Element)) return;

    // 部分输入法提交时浏览器未标记可信事件，仅允许结束当前字段的真实组字
    const finishing = event instanceof CompositionEvent && event.type === 'compositionend' && event.target === this.composing;
    if (!event.isTrusted && !finishing) return;

    if (finishing) this.composing = undefined;

    try {
      const element = event.target;
      const mouseEvent = MOUSE_EVENTS.find(name => name === event.type);
      const action = event instanceof MouseEvent && (mouseEvent || event.type === 'click')
        ? this.captureMouseAction(event, element, mouseEvent)
        : this.captureFieldAction(event, element);
      if (!action) return;
      if (!isSyncAction(action)) throw new Error('操作目标或输入值超出长度限制。');

      if (action.type === 'input' && !action.isComposing) {
        const key = JSON.stringify([action.target, action.value, action.selection]);
        if (this.lastInput === key) return;

        this.lastInput = key;
      } else {
        this.lastInput = undefined;
      }

      this.flushScroll();
      this.send({
        action,
        type: 'action',
      });
    } catch (error) {
      this.send({
        error: toSyncError(error),
        event: event.type,
        type: 'sync-error',
      });
    }
  };

  private captureFieldAction(event: Event, element: Element): SyncAction | undefined {
    if (element instanceof HTMLInputElement && element.type === 'file') {
      // 在组件清空控件前采集文件列表，后续 change 事件不重复同步
      if (event.type !== 'input' || !element.files) return;

      const target = this.targets.capture(element);
      if (!target) return;
      return {
        files: element.files,
        target,
        type: 'files',
      };
    }

    const field = editableFrom(element);
    if (!field || field === this.checkedByClick) return;

    const target = this.targets.capture(field);
    if (!target) return;

    if (event instanceof CompositionEvent) {
      const { data, type } = event;
      if (type === 'compositionstart') this.composing = element;
      if (type === 'compositionstart' || type === 'compositionupdate') {
        return {
          data,
          event: type,
          target,
          type: 'composition',
        };
      }

      // 切换输入法时不一定再有普通输入事件，结束时保留完整值和光标位置
      const value = this.getFieldValue(field);
      if (typeof value !== 'string') return;

      const selection = this.getSelection(field);

      return {
        data,
        event: 'compositionend',
        ...(selection && { selection }),
        target,
        type: 'composition',
        value,
      };
    }

    const value = this.getFieldValue(field);

    if (event.type === 'change') {
      return {
        target,
        type: 'change',
        value,
      };
    }

    const selection = this.getSelection(field);
    const input = event instanceof InputEvent
      ? {
          data: event.data,
          inputType: event.inputType,
          ...(event.isComposing && { isComposing: true }),
        }
      : {};

    if (selection) {
      this.lastSelection = {
        field,
        key: JSON.stringify(selection),
      };
    }
    return {
      target,
      type: 'input',
      value,
      ...input,
      ...(selection && { selection }),
    };
  }

  private readonly captureFocus = (event: FocusEvent) => {
    if (!event.isTrusted) return;

    if (!this.enabled) {
      if (event.type === 'focusin') this.focus.apply(null);
      return;
    }

    try {
      const candidate = event.type === 'focusin' ? event.target : event.relatedTarget;
      const target = candidate instanceof Element ? this.targets.capture(candidate) : undefined;
      if (event.type === 'focusout' && target) return;
      if (!target && !this.hasCapturedFocus) return;

      const action: SyncAction = {
        target: target ?? null,
        type: 'focus',
        visible: Boolean(target && candidate instanceof Element && candidate.matches(':focus-visible')),
      };
      if (!isSyncAction(action)) throw new Error('焦点目标超出长度限制。');
      this.flushScroll();
      this.hasCapturedFocus = Boolean(target);
      this.send({
        action,
        type: 'action',
      });
    } catch (error) {
      this.send({
        error: toSyncError(error),
        event: event.type,
        type: 'sync-error',
      });
    }
  };

  private readonly captureHover = (event: MouseEvent) => {
    if (!this.enabled || !event.isTrusted || !(event.target instanceof Element)) return;

    this.clearPointer();
    const entering = event.type === 'mouseover';
    // 文档内的移入和移出成对触发，只记录移出。来自文档外的移入单独记录
    if (entering && event.relatedTarget instanceof Element) return;

    this.pointerTarget = null;
    this.lastPointer = undefined;

    try {
      const previous = entering ? null : event.target;
      const next = entering ? event.target : event.relatedTarget;
      // 复合控件的选中项可能覆盖输入框，按控件内的位置同步悬停
      const origin = this.targets.hoverRegion(previous) ?? previous;
      const region = this.targets.hoverRegion(next);
      const from = this.targets.mouse(origin, true);
      const target = this.targets.mouse(region ?? next, true);
      const reference = region ?? (from ? origin : next);
      if (from === target || !(reference instanceof Element)) return;

      // 按事件元素的尺寸记录相对坐标，保留鼠标离开元素的方向
      const action: SyncAction = {
        buttons: event.buttons,
        from,
        target,
        type: 'hover',
        ...this.mousePosition(reference, event),
      };
      if (!isSyncAction(action)) return;

      if (target && target !== 'background' && next instanceof Element) this.pointerTarget = next;

      this.flushScroll();
      this.send({
        action,
        type: 'action',
      });
    } catch (error) {
      this.send({
        error: toSyncError(error),
        event: event.type,
        type: 'sync-error',
      });
    }
  };

  private readonly captureKey = (event: KeyboardEvent) => {
    if (!this.enabled || !event.isTrusted) return;

    const { code, isComposing, key } = event;
    if (!isNavigationKey(key, code, isComposing)) return;
    if (key !== 'Escape' && (event.altKey || event.ctrlKey || event.metaKey)) return;

    const target = this.targets.mouse(event.target) ?? (key === 'Escape' ? 'background' : null);
    if (!target) return;

    const action: SyncAction = {
      code,
      event: event.type === 'keydown' ? 'keydown' : 'keyup',
      ...(isComposing && { isComposing }),
      key,
      repeat: event.repeat,
      shiftKey: event.shiftKey,
      target,
      type: 'key',
    };
    if (!isSyncAction(action)) return;

    this.flushScroll();
    this.send({
      action,
      type: 'action',
    });
  };

  private captureMouseAction(
    event: MouseEvent,
    element: Element,
    mouseEvent: (typeof MOUSE_EVENTS)[number] | undefined,
  ): SyncAction | undefined {
    this.clearPointer();
    if (event.type === 'click') {
      // 原生 label 激活可能再次触发关联控件的 click 事件
      if (element === this.labelControl) return;

      this.labelControl = labelControlFor(element);
      const control = this.labelControl ?? element;
      if (control.matches('input[type="file"]')) return;

      if (control instanceof HTMLInputElement && control.matches(CHECK_INPUT_SELECTOR)) {
        this.checkedByClick = control;
      }

      clearTimeout(this.clickTimer);
      this.clickTimer = setTimeout(this.clearClick, 0);
    }

    if (event.type === 'mouseup' && event.button === 0) {
      if (this.dragOrigin?.moved) this.pendingDrag = this.dragPosition(event, this.dragOrigin);
      this.flushDrag();
      this.dragOrigin = undefined;
    }

    const target = this.targets.mouse(element);
    if (!target) return;

    let drag: DragBounds | undefined;

    if (event.type === 'mousedown' && event.button === 0) {
      this.lastDrag = undefined;
      this.dragOrigin = {
        moved: false,
        x: event.clientX,
        y: event.clientY,
      };
      drag = getDragBounds(element, event);
    }

    const details = {
      ...this.mousePosition(element, event),
      button: event.button,
      buttons: event.buttons,
      detail: event.detail,
      target,
    };

    return mouseEvent
      ? {
          ...details,
          event: mouseEvent,
          type: 'mouse',
          ...(drag && { drag }),
        }
      : {
          ...details,
          type: 'click',
        };
  }

  private readonly captureMove = (event: MouseEvent) => {
    if (!this.enabled || !event.isTrusted) return;

    if (!event.buttons) {
      const { clientX: x, clientY: y } = event;
      // 未匹配到可同步元素时仅采集背景
      if (event.target !== this.pointerTarget && !this.targets.isBackground(event.target)) return;

      this.pendingPointer = {
        x,
        y,
      };
      // 跟随面板每帧取最新位置，分享数据由录制器单独降采样
      this.pointerFrame ||= requestAnimationFrame(this.flushPointer);
      return;
    }

    if (!this.dragOrigin || !(event.buttons & 1)) return;

    this.dragOrigin.moved = true;
    this.pendingDrag = this.dragPosition(event, this.dragOrigin);
    this.dragFrame ||= requestAnimationFrame(this.flushDrag);
  };

  private readonly captureScroll = (event: Event) => {
    if (!event.isTrusted) return;
    if (!this.enabled) return;

    const container = event.target;
    if (!(container instanceof Document) && !(container instanceof Element)) return;

    try {
      let action: ScrollAction;

      if (container instanceof Document || container === document.scrollingElement) {
        action = {
          left: this.getViewportScrollLeft(),
          target: 'viewport',
          top: scrollY,
          type: 'scroll',
        };
      } else {
        // 滚动容器和外层包装节点可能共享后代文本，不能用文本区分
        const target = this.pendingScroll.get(container)?.target ?? this.targets.capture(container, false);
        if (!target || target === 'viewport') return;

        action = {
          left: container.scrollLeft,
          target,
          top: container.scrollTop,
          type: 'scroll',
        };
      }

      if (!isSyncAction(action)) throw new Error('滚动目标超出长度限制。');
      const source = action.target === 'viewport' ? document : container;
      this.pendingScroll.delete(source);
      this.pendingScroll.set(source, action);
      this.scrollTimer ??= setTimeout(this.flushScroll, SCROLL_INTERVAL_MS);
    } catch (error) {
      this.send({
        error: toSyncError(error),
        event: event.type,
        type: 'sync-error',
      });
    }
  };

  private readonly captureSelection = (event: Event) => {
    if (!this.enabled || !event.isTrusted) return;

    // 表单回填也会触发未聚焦控件的选区事件，只同步当前焦点控件的选区
    const active = document.activeElement;
    if (!active || (event.target !== document && event.target !== active)) return;

    const field = editableFrom(active);
    if (!field) return;

    const selection = this.getSelection(field);
    if (!selection) return;

    const key = JSON.stringify(selection);
    if (this.lastSelection?.field === field && this.lastSelection.key === key) return;

    const target = this.targets.capture(field);
    if (!target) return;

    const action: SyncAction = {
      selection,
      target,
      type: 'selection',
    };
    if (!isSyncAction(action)) return;

    this.lastSelection = {
      field,
      key,
    };
    this.send({
      action,
      type: 'action',
    });
  };

  private readonly clearClick = () => {
    this.labelControl = null;
    this.checkedByClick = undefined;
  };

  private clearPointer() {
    cancelAnimationFrame(this.pointerFrame);
    this.pointerFrame = 0;
    this.pendingPointer = undefined;
  }

  private dragPosition(event: MouseEvent, origin: DragOrigin): DragAction {
    return {
      type: 'drag',
      x: event.clientX - origin.x,
      y: event.clientY - origin.y,
    };
  }

  private readonly flushDrag = () => {
    cancelAnimationFrame(this.dragFrame);
    this.dragFrame = 0;
    const action = this.pendingDrag;

    if (action && (action.x !== this.lastDrag?.x || action.y !== this.lastDrag.y)) {
      this.send({
        action,
        type: 'action',
      });
      this.lastDrag = action;
    }

    this.pendingDrag = undefined;
  };

  private readonly flushPointer = () => {
    const point = this.pendingPointer;
    this.clearPointer();
    if (!point) return;

    const { x, y } = point;
    const last = this.lastPointer;
    if (last && Math.hypot(x - last.x, y - last.y) < 2) return;

    // 复用悬停位置，按目标元素的尺寸映射不同宽度的面板。背景按视口映射
    const target = this.pointerTarget;
    const rect = target && (this.targets.hoverRegion(target) ?? target).getBoundingClientRect();
    this.lastPointer = point;
    this.send({
      type: 'pointer',
      x: pointerCoordinate(x - (rect?.left ?? 0), rect?.width || innerWidth),
      y: pointerCoordinate(y - (rect?.top ?? 0), rect?.height || innerHeight),
    });
  };

  private readonly flushScroll = () => {
    for (const action of this.pendingScroll.values()) {
      this.send({
        action,
        type: 'action',
      });
    }

    this.resetScroll();
  };

  private getFieldValue(element: Editable): FieldValue {
    if (element instanceof HTMLSelectElement) {
      return Array.from(element.selectedOptions, option => option.value);
    }

    if (element instanceof HTMLInputElement && element.matches(CHECK_INPUT_SELECTOR)) {
      return element.checked;
    }

    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      return element.value;
    }
    return element.innerText;
  }

  private getSelection(element: Element): TextSelection | undefined {
    if (!(element instanceof HTMLInputElement) && !(element instanceof HTMLTextAreaElement)) return;

    const { selectionDirection, selectionEnd, selectionStart } = element;
    if (selectionStart === null || selectionEnd === null) return;
    return {
      direction: selectionDirection ?? 'none',
      end: selectionEnd,
      start: selectionStart,
    };
  }

  private getViewportScrollLeft(): ViewportScrollLeft {
    const end = viewportScrollEnd();
    if (end === 0) return null;

    const distance = Math.sign(end) * scrollX;
    if (distance <= 0.5) return 'start';
    if (distance >= Math.abs(end) - 0.5) return 'end';
    return scrollX - canvasOffset(this.canvas);
  }

  private mousePosition(element: Element, event: MouseEvent) {
    const { height, left, top, width } = element.getBoundingClientRect();

    return {
      x: (event.clientX - left) / (width || 1),
      y: (event.clientY - top) / (height || 1),
    };
  }

  private reset() {
    this.resetScroll();
    this.clearPointer();
    this.lastPointer = undefined;
    this.pointerTarget = null;
    this.pendingDrag = undefined;
    this.flushDrag();
    this.dragOrigin = undefined;
    this.composing = undefined;
    this.lastSelection = undefined;
    this.hasCapturedFocus = false;
    this.lastInput = undefined;
    clearTimeout(this.clickTimer);
    this.clearClick();
    this.focus.apply(null);
  }

  private resetScroll() {
    clearTimeout(this.scrollTimer);
    this.scrollTimer = undefined;
    this.pendingScroll.clear();
  }
}
