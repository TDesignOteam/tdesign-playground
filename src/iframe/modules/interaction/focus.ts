import { interactionStyles } from './styles';

const FOCUS_ATTRIBUTE = 'data-playground-focus';
const FOCUS_WITHIN_ATTRIBUTE = 'data-playground-focus-within';
const FOCUS_VISIBLE_ATTRIBUTE = 'data-playground-focus-visible';

/**
 * 同步跟随面板的焦点样式和焦点事件
 */
export class FocusMirror {
  private active: Element | null = null;
  private ancestors: Element[] = [];
  private restoreFocus: (() => void) | undefined;

  apply(next: Element | null, visible = false) {
    if (next) interactionStyles.extend();
    if (this.active === next) {
      next?.toggleAttribute(FOCUS_VISIBLE_ATTRIBUTE, visible);
      return;
    }

    const previous = this.active;
    this.active = next;
    previous?.removeAttribute(FOCUS_ATTRIBUTE);
    previous?.removeAttribute(FOCUS_VISIBLE_ATTRIBUTE);
    for (const ancestor of this.ancestors) {
      ancestor.removeAttribute(FOCUS_WITHIN_ATTRIBUTE);
    }

    this.ancestors = [];
    if (previous) this.emitFocus(previous, 'blur', next);
    if (!next) return;

    // 通过属性还原焦点样式，避免移动主面板的真实焦点
    next.setAttribute(FOCUS_ATTRIBUTE, '');
    next.toggleAttribute(FOCUS_VISIBLE_ATTRIBUTE, visible);
    for (let node: Element | null = next; node; node = node.parentElement) {
      node.setAttribute(FOCUS_WITHIN_ATTRIBUTE, '');
      this.ancestors.push(node);
    }

    this.emitFocus(next, 'focus', previous);
  }

  setFollowing(following: boolean) {
    if (!following) {
      this.restoreFocus?.();
      this.restoreFocus = undefined;
      return;
    }

    if (this.restoreFocus) return;

    // 组件处理回放事件时可能调用原生 focus，使键盘焦点离开主面板
    const prototype = HTMLElement.prototype;
    const focus = prototype.focus;
    const ignoreFocus = () => {};
    prototype.focus = ignoreFocus;
    this.restoreFocus = () => {
      if (prototype.focus === ignoreFocus) prototype.focus = focus;
    };
  }

  private emitFocus(element: Element, type: 'focus' | 'blur', relatedTarget: Element | null) {
    element.dispatchEvent(new FocusEvent(type, { relatedTarget, composed: true }));
    element.dispatchEvent(new FocusEvent(type === 'focus' ? 'focusin' : 'focusout', { relatedTarget, bubbles: true, composed: true }));
  }
}
