import { CHECK_INPUT_SELECTOR, SYNC_ID_ATTRIBUTE } from '@playground/common/dom';
import { POINTER_SCALE } from '@playground/common/protocol';
import { canvasOffset, viewportScrollEnd } from '@playground/iframe/modules/canvas';

import { ReplayIndicators } from './pointer';
import { HoverMirror } from './styles';
import { editableFrom, getDragBounds, labelControlFor } from './targets';

import type { DragAxis, FieldValue, PlaybackState, SyncAction, SyncTarget, TextSelection, ViewportScrollLeft } from '@playground/common/protocol';
import type { FocusMirror } from './focus';
import type { InteractionTargets } from './targets';

type Editable = NonNullable<ReturnType<typeof editableFrom>>;
type HoverAction = Extract<SyncAction, { type: 'hover' }>;
type MouseAction = Extract<SyncAction, { type: 'click' | 'mouse' }>;
type DragAction = Extract<SyncAction, { type: 'drag' }>;
type FieldAction = Extract<SyncAction, { type: 'change' | 'composition' | 'input' }>;
type MousePoint = Pick<MouseEvent, 'clientX' | 'clientY'>;
type DragOrigin = MousePoint & {
  element: Element;
  scaleX: number;
  scaleY: number;
};

const MOUSE_OPTIONS = {
  bubbles: true,
  cancelable: true,
  composed: true,
};

function continuesComposition(action: SyncAction) {
  if (action.type === 'composition') return action.event !== 'compositionstart';
  if (action.type === 'input' || action.type === 'key') return action.isComposing;
  return false;
}

function mouseOptions(element: Element, action: MouseAction) {
  const bounds = element.getBoundingClientRect();

  return {
    ...MOUSE_OPTIONS,
    button: action.button,
    buttons: action.buttons,
    clientX: bounds.left + action.x * (bounds.width || 1),
    clientY: bounds.top + action.y * (bounds.height || 1),
    detail: action.detail,
    view: window,
  };
}

/**
 * 将回放点击安排在浏览器执行下一帧的动画帧回调之前
 */
async function waitForClickFrame() {
  const startTime = document.timeline.currentTime;
  if (document.hidden || startTime === null) return;

  /* 无目标动画在文档时间线推进时完成，不改变示例样式。
     此时点击处理器注册的帧回调仍可在本帧执行，避免后续异步任务先更新布局。 */
  const frame = new Animation(new KeyframeEffect(null, null, 1));
  frame.startTime = startTime;

  // 屏幕外的预览可能暂停渲染，限制等待时间以免阻塞同步队列
  const timeout = setTimeout(() => frame.finish(), 100);

  try {
    await frame.finished;
  } finally {
    clearTimeout(timeout);
  }
}

class MouseReplay {
  private lastPoint: MousePoint | undefined;
  private origin: DragOrigin | undefined;

  apply(element: Element, action: Extract<MouseAction, { type: 'mouse' }>) {
    const options = mouseOptions(element, action);

    if (action.event === 'mousedown' && action.button === 0) {
      const bounds = action.drag && getDragBounds(element, options);
      const x = this.dragAxis(options.clientX, action.drag?.x, bounds?.x);
      const y = this.dragAxis(options.clientY, action.drag?.y, bounds?.y);
      options.clientX = x.position;
      options.clientY = y.position;
      this.origin = {
        clientX: x.position,
        clientY: y.position,
        element,
        scaleX: x.scale,
        scaleY: y.scale,
      };
      this.lastPoint = undefined;
    }

    if (action.event === 'mouseup' && action.button === 0) {
      Object.assign(options, this.lastPoint);
      this.origin = undefined;
      this.lastPoint = undefined;
    }

    element.dispatchEvent(new MouseEvent(action.event, options));
  }

  drag(action: DragAction) {
    if (!this.origin) return;

    const target = this.origin.element.isConnected ? this.origin.element : document;

    this.lastPoint = {
      clientX: this.origin.clientX + action.x * this.origin.scaleX,
      clientY: this.origin.clientY + action.y * this.origin.scaleY,
    };
    target.dispatchEvent(new MouseEvent('mousemove', {
      ...MOUSE_OPTIONS,
      ...this.lastPoint,
      buttons: 1,
      view: window,
    }));
  }

  reset() {
    if (!this.origin) return;

    document.dispatchEvent(new MouseEvent('mouseup', {
      ...MOUSE_OPTIONS,
      ...(this.lastPoint ?? this.origin),
      view: window,
    }));
    this.origin = undefined;
    this.lastPoint = undefined;
  }

  private dragAxis(position: number, source?: DragAxis | null, target?: DragAxis | null) {
    if (!source || !target) {
      return {
        position,
        scale: 1,
      };
    }

    // 按下位置和后续位移使用相同的比例，避免指针偏离手柄中心时产生误差
    const scale = target.size / source.size;

    return {
      position: position - target.offset + source.offset * scale,
      scale,
    };
  }
}

export class InteractionReplay {
  private readonly hover = new HoverMirror();
  private readonly indicators = new ReplayIndicators();
  private readonly mouse = new MouseReplay();
  private composing?: Editable;
  private hovered: Element | null = null;
  private pointerTarget: Element | 'background' | null = null;

  constructor(private readonly targets: InteractionTargets, private readonly canvas: HTMLElement, private readonly focus: FocusMirror) {}

  async apply(action: SyncAction, signal: AbortSignal) {
    signal.throwIfAborted();
    switch (action.type) {
      case 'drag': {
        this.mouse.drag(action);
        return;
      }

      case 'hover': {
        this.applyHover(action);
        return;
      }

      case 'scroll': {
        if (action.target === 'viewport') {
          await this.applyScroll(window, this.resolveViewportScrollLeft(action.left), action.top, signal);
          return;
        }

        // 浮层可能已经关闭，跳过已消失容器的滚动以继续回放后续操作
        const container = action.target.scope === 'portal'
          ? this.targets.resolve(action.target)
          : await this.findTarget(action.target, signal);
        if (container) await this.applyScroll(container, action.left, action.top, signal);
        return;
      }
    }

    const { target } = action;

    if (target === null) {
      this.focus.apply(null);
      return;
    }

    if (action.type === 'click') await waitForClickFrame();

    // 组字期间组件可能更改占位文本等定位属性，后续事件仍属于开始组字的输入框
    const field = this.composing?.isConnected && continuesComposition(action) ? this.composing : undefined;
    const element = target === 'background' ? document.body : field ?? await this.findTarget(target, signal);
    signal.throwIfAborted();

    // 原始鼠标事件和导航按键仍可由禁用元素的祖先处理
    if (action.type === 'mouse') {
      this.mouse.apply(element, action);
      return;
    }

    if (action.type === 'key') {
      const { code, isComposing, key, repeat, shiftKey } = action;

      element.dispatchEvent(new KeyboardEvent(action.event, {
        ...MOUSE_OPTIONS,
        code,
        isComposing,
        key,
        repeat,
        shiftKey,
        view: window,
      }));
      return;
    }

    if (target !== 'background' && element.closest(this.targets.disabledSelector)) {
      throw new Error('目标已禁用');
    }

    switch (action.type) {
      case 'files': {
        this.applyFiles(element, action.files);
        return;
      }

      case 'focus': {
        this.focus.apply(element, action.visible);
        return;
      }

      case 'click': {
        this.applyClick(element, mouseOptions(element, action));
        return;
      }

      case 'selection': {
        this.restoreSelection(element, action.selection);
        return;
      }

      case 'change':
      case 'composition':
      case 'input': {
        this.applyFieldAction(element, action);
      }
    }
  }

  movePointer(x: number, y: number) {
    const target = this.pointerTarget;
    if (target === 'background') return this.indicators.move(x, y);
    if (!target?.isConnected) return this.indicators.hidePointer();

    const rect = target.getBoundingClientRect();

    if (this.targets.hoverRegion(target) === target) {
      const clientX = rect.left + x / POINTER_SCALE * rect.width;
      const clientY = rect.top + y / POINTER_SCALE * rect.height;

      this.updateHover(this.hitWithin(target, clientX, clientY), {
        clientX,
        clientY,
      }, 0);
    }

    this.indicators.move(x, y, rect);
  }

  reset(playback: PlaybackState, following: boolean) {
    this.composing = undefined;
    this.pointerTarget = null;
    this.hovered = null;
    this.mouse.reset();
    this.indicators.reset(playback, following);
    this.hover.apply(null);
  }

  private applyClick(element: Element, options: MouseEventInit) {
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

  private applyFieldAction(element: Element, action: FieldAction) {
    const field = editableFrom(element);
    if (!field) throw new Error('目标不可编辑');

    if (action.type !== 'composition' || action.event === 'compositionend') {
      this.writeValue(field, action.value);
      if (action.type !== 'change' && action.selection) {
        this.restoreSelection(field, action.selection);
      }
    }

    const options = {
      bubbles: true,
      composed: true,
    };

    if (action.type === 'composition') {
      this.composing = action.event === 'compositionend' ? undefined : field;
      field.dispatchEvent(new CompositionEvent(action.event, {
        ...options,
        cancelable: action.event === 'compositionstart',
        data: action.data,
        view: window,
      }));
      return;
    }

    const event = action.type === 'input'
      ? new InputEvent('input', {
          ...options,
          data: action.data,
          inputType: action.inputType,
          isComposing: action.isComposing,
        })
      : new Event('change', options);

    field.dispatchEvent(event);
  }

  private applyFiles(element: Element, files: FileList) {
    if (!(element instanceof HTMLInputElement) || element.type !== 'file') {
      throw new Error('目标不是文件选择器。');
    }

    if (!element.multiple && files.length > 1) {
      throw new Error('目标文件选择器不支持多选。');
    }

    element.files = files;
    element.dispatchEvent(new Event('input', {
      bubbles: true,
      composed: true,
    }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }

  private applyHover(action: HoverAction) {
    const from = this.hoverElement(action.from);
    const target = this.hoverElement(action.target);
    // 无法匹配元素时不能把元素内的相对坐标映射到整个视口
    this.pointerTarget = action.target === 'background' ? 'background' : target;
    if (!this.pointerTarget) this.indicators.hidePointer();
    const region = target && this.targets.hoverRegion(target) === target;
    const bounds = (region || action.from === null ? target : from)?.getBoundingClientRect();
    const position = bounds
      ? {
          clientX: bounds.left + action.x * (bounds.width || 1),
          clientY: bounds.top + action.y * (bounds.height || 1),
        }
      : {};
    const hit = region && position.clientX !== undefined
      ? this.hitWithin(target, position.clientX, position.clientY)
      : target;

    this.updateHover(hit, position, action.buttons);
  }

  private applyScroll(container: Window | Element, left: number, top: number, signal: AbortSignal) {
    signal.throwIfAborted();

    const { overflowX, overflowY } = this.getScrollStyle(container);
    const scrollLeft = overflowX === 'hidden' || overflowX === 'clip' ? undefined : left;
    const scrollTop = overflowY === 'hidden' || overflowY === 'clip' ? undefined : top;
    if (scrollLeft === undefined && scrollTop === undefined) return;

    container.scrollTo({
      behavior: 'instant',
      left: scrollLeft,
      top: scrollTop,
    });

    return new Promise<void>((resolve) => {
      // 在下一次操作前为原生滚动监听器预留渲染时机
      const frame = requestAnimationFrame(finish);
      const timeout = setTimeout(finish, 100);
      signal.addEventListener('abort', finish, { once: true });

      function finish() {
        cancelAnimationFrame(frame);
        clearTimeout(timeout);
        signal.removeEventListener('abort', finish);
        resolve();
      }
    });
  }

  private async findTarget(target: SyncTarget, signal: AbortSignal) {
    const { anchor } = target;

    if (anchor && anchor.count !== 1) {
      throw new Error(`主面板中有 ${anchor.count} 个 <${anchor.tag}> 匹配 ${anchor.by}=${JSON.stringify(anchor.value)}，无法唯一定位回放目标。请设置唯一的 ${SYNC_ID_ATTRIBUTE}。`);
    }

    const deadline = performance.now() + 2500;

    while (performance.now() < deadline) {
      signal.throwIfAborted();
      const element = this.targets.resolve(target);
      if (element) return element;

      await new Promise(resolve => setTimeout(resolve, 25));
    }

    throw new Error('等待后仍未在跟随面板找到匹配且可见的元素。');
  }

  private getScrollStyle(container: Window | Element) {
    if (container instanceof Element) return getComputedStyle(container);

    const root = getComputedStyle(document.documentElement);

    // 根元素两轴均为 visible 且未启用包含时，视口可以采用 body 的溢出设置
    if (root.overflowX === 'visible' && root.overflowY === 'visible' && root.contain === 'none') {
      const body = getComputedStyle(document.body);
      if (body.display !== 'none' && body.contain === 'none') return body;
    }
    return root;
  }

  private hitWithin(region: Element, x: number, y: number) {
    const hit = document.elementFromPoint(x, y);
    return hit && region.contains(hit) ? hit : null;
  }

  private hoverBoundary(element: Element | null, relatedTarget: Element | null) {
    const path: Element[] = [];

    for (let current = element; current && !current.contains(relatedTarget); current = current.parentElement) {
      path.push(current);
    }
    return path;
  }

  private hoverElement(target: HoverAction['target']) {
    if (target === null) return null;
    if (target === 'background') return document.body;
    return this.targets.resolve(target) ?? null;
  }

  private resolveViewportScrollLeft(left: ViewportScrollLeft) {
    if (left === null) return scrollX;
    if (left === 'start') return 0;
    if (left === 'end') return viewportScrollEnd();
    return left + canvasOffset(this.canvas);
  }

  private restoreSelection(element: Element, selection: TextSelection) {
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      if (element.selectionStart !== null) {
        element.setSelectionRange(selection.start, selection.end, selection.direction);
      }
    }
  }

  private updateHover(target: Element | null, position: Partial<MousePoint>, buttons: number) {
    const from = this.hovered;
    if (from === target) return;

    this.hovered = target;
    this.hover.apply(target);

    const leaving = this.hoverBoundary(from, target);
    const entering = this.hoverBoundary(target, from).reverse();
    const leave = {
      ...position,
      buttons,
      relatedTarget: target,
      view: window,
    };
    const enter = {
      ...position,
      buttons,
      relatedTarget: from,
      view: window,
    };

    // 原生监听器使用非冒泡的移入移出事件，React 通过冒泡事件合成对应的处理器
    from?.dispatchEvent(new MouseEvent('mouseout', {
      ...leave,
      ...MOUSE_OPTIONS,
    }));
    for (const element of leaving) {
      element.dispatchEvent(new MouseEvent('mouseleave', leave));
    }

    target?.dispatchEvent(new MouseEvent('mouseover', {
      ...enter,
      ...MOUSE_OPTIONS,
    }));
    for (const element of entering) {
      element.dispatchEvent(new MouseEvent('mouseenter', enter));
    }
  }

  private writeValue(element: Editable, value: FieldValue) {
    if (element instanceof HTMLSelectElement && Array.isArray(value)) {
      const selected = new Set(value);
      const options = Array.from(element.options);
      const available = new Set(options.filter(option => !option.disabled && !option.closest('optgroup:disabled')).map(option => option.value));

      if (value.some(item => !available.has(item)) || (!element.multiple && value.length > 1)) {
        throw new Error('下拉框有无法选中的值。');
      }

      const before = this.indicators.selection(element);

      if (element.multiple) {
        options.forEach((option) => {
          option.selected = selected.has(option.value);
        });
      } else {
        element.selectedIndex = options.findIndex(option => selected.has(option.value));
      }

      this.indicators.showSelection(element, before);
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
}
